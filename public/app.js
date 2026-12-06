const $ = (s) => document.querySelector(s);
const storeKey = "studyforge-v1";
let decks = [];
try { decks = JSON.parse(localStorage.getItem(storeKey) || "[]"); } catch { decks = []; }
let draft = [], currentDeck = null, cardIndex = 0, selectedFile = null, editingDeckId = null;
const save = () => localStorage.setItem(storeKey, JSON.stringify(decks));
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
function go(page) {
  ["home","create","library","study"].forEach(p => $("#"+p+"Page").hidden = p !== page);
  document.querySelectorAll(".nav").forEach(n => n.classList.toggle("active", n.dataset.page === page));
  $("#pageTitle").textContent = ({home:"おかえりなさい。",create:"問題を作成する",library:"あなたの問題集",study:"学習モード"})[page];
  if (page === "home") renderHome();
  if (page === "library") renderLibrary();
}
document.querySelectorAll("[data-page]").forEach(b => b.onclick = () => go(b.dataset.page));
document.querySelectorAll("[data-goto]").forEach(b => b.onclick = () => go(b.dataset.goto));
$("#today").textContent = new Intl.DateTimeFormat("ja-JP", {dateStyle:"full"}).format(new Date());

function renderStats() {
  const all = decks.flatMap(d => d.items || []);
  $("#deckCount").textContent = decks.length;
  $("#questionCount").textContent = all.length;
  $("#masteredCount").textContent = all.filter(x => x.mastered).length;
  $("#accuracy").textContent = all.length ? Math.round(all.filter(x => x.mastered).length / all.length * 100) + "%" : "—";
}
function deckCard(d) {
  return `<article class="deck"><small class="eyebrow">STUDY SET</small><h3>${escapeHtml(d.name)}</h3><p>${(d.items||[]).length} 問 · ${new Date(d.created || Date.now()).toLocaleDateString("ja-JP")}</p><div class="deck-actions"><button class="button button-primary" data-study="${escapeHtml(d.id)}">学習を始める →</button><button class="button button-quiet" data-edit="${escapeHtml(d.id)}">編集</button><button class="button button-danger" data-delete="${escapeHtml(d.id)}">削除</button></div></article>`;
}
function bindDeckActions() {
  document.querySelectorAll("[data-study]").forEach(b => b.onclick = () => startStudy(b.dataset.study));
  document.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editDeck(b.dataset.edit));
  document.querySelectorAll("[data-delete]").forEach(b => b.onclick = () => deleteDeck(b.dataset.delete));
}
function renderHome() {
  renderStats();
  $("#recentDecks").className = "deck-grid" + (decks.length ? "" : " empty-state");
  $("#recentDecks").innerHTML = decks.length ? decks.slice(-3).reverse().map(deckCard).join("") : "まだ問題集がありません。「問題を作成」から始めよう。";
  bindDeckActions();
}
function renderLibrary() {
  $("#allDecks").className = "deck-grid" + (decks.length ? "" : " empty-state");
  $("#allDecks").innerHTML = decks.length ? decks.slice().reverse().map(deckCard).join("") : "問題集はまだありません。";
  bindDeckActions();
}
function deleteDeck(id) {
  const target = decks.find(d => d.id === id);
  if (!target || !confirm(`「${target.name}」を削除しますか？この操作は元に戻せません。`)) return;
  decks = decks.filter(d => d.id !== id);
  if (currentDeck?.id === id) currentDeck = null;
  save(); renderLibrary(); renderStats();
}

function renderEditorItems(container, items) {
  container.innerHTML = items.map((x,i) => `<div class="review-item editor-item" data-editor-item="${i}">
    <div class="editor-item-head"><label>問題 ${i+1}</label><button type="button" class="text-button remove-editor-item" data-remove-item="${i}">削除</button></div>
    <label>問題<textarea data-q="${i}" placeholder="問題を入力">${escapeHtml(x.question)}</textarea></label>
    <label>答え<input data-a="${i}" value="${escapeHtml(x.answer)}" placeholder="答えを入力"></label>
    <label>補足（任意）<textarea data-e="${i}" placeholder="覚えるポイントなど">${escapeHtml(x.explanation || "")}</textarea></label>
  </div>`).join("");
  container.querySelectorAll("[data-remove-item]").forEach(b => b.onclick = () => {
    const i = Number(b.dataset.removeItem);
    const latest = collectEditorItems(container);
    latest.splice(i, 1);
    items.splice(0, items.length, ...latest);
    if (!items.length) items.push({question:"",answer:"",explanation:""});
    renderEditorItems(container, items);
  });
}
function collectEditorItems(container) {
  return [...container.querySelectorAll(".editor-item")].map((el) => ({
    question: el.querySelector("[data-q]").value.trim(),
    answer: el.querySelector("[data-a]").value.trim(),
    explanation: el.querySelector("[data-e]").value.trim(),
    mastered: false
  }));
}
function openReview() {
  editingDeckId = null;
  $("#reviewTitle").textContent = "AIで作成した問題を確認";
  $("#deckName").value = "";
  renderEditorItems($("#reviewList"), draft);
  $("#saveDeck").textContent = "問題集を保存する";
  $("#modal").hidden = false;
}
function editDeck(id) {
  const d = decks.find(x => x.id === id);
  if (!d) return;
  editingDeckId = id;
  draft = (d.items || []).map(x => ({...x}));
  $("#reviewTitle").textContent = "問題集を編集する";
  $("#deckName").value = d.name;
  renderEditorItems($("#reviewList"), draft);
  $("#saveDeck").textContent = "変更を保存する";
  $("#modal").hidden = false;
}
$("#closeModal").onclick = () => { $("#modal").hidden = true; editingDeckId = null; };
$("#saveDeck").onclick = () => {
  const items = collectEditorItems($("#reviewList"));
  if (!items.length || items.some(x => !x.question || !x.answer)) {
    alert("すべての問題に「問題」と「答え」を入力してください。"); return;
  }
  if (editingDeckId) {
    const d = decks.find(x => x.id === editingDeckId);
    if (d) { d.name = $("#deckName").value.trim() || "新しい問題集"; d.items = items.map((x,i) => ({...x, mastered: d.items?.[i]?.mastered || false})); }
  } else {
    decks.push({id:newId(), name:$("#deckName").value.trim() || "新しい問題集", created:new Date().toISOString(), items});
  }
  save(); $("#modal").hidden = true; editingDeckId = null; renderLibrary(); renderStats(); go("library");
};

let manualItems = [{question:"",answer:"",explanation:""}];
function renderManualItems() { renderEditorItems($("#manualItems"), manualItems); }
$("#addManualItem").onclick = () => { manualItems = collectEditorItems($("#manualItems")); manualItems.push({question:"",answer:"",explanation:""}); renderManualItems(); };
$("#saveManualDeck").onclick = () => {
  const items = collectEditorItems($("#manualItems"));
  if (!items.length || items.some(x => !x.question || !x.answer)) {
    $("#manualStatus").textContent = "問題と答えを入力してください。"; return;
  }
  decks.push({id:newId(), name:$("#manualDeckName").value.trim() || "新しい問題集", created:new Date().toISOString(), items});
  save(); manualItems = [{question:"",answer:"",explanation:""}]; renderManualItems();
  $("#manualDeckName").value = ""; $("#manualStatus").textContent = "問題集を保存しました！";
  renderStats(); go("library");
};
renderManualItems();

$("#imageInput").onchange = e => { selectedFile = e.target.files[0]; showPreview(); };
function showPreview() {
  if (!selectedFile) return;
  $("#preview").src = URL.createObjectURL(selectedFile);
  $("#preview").hidden = false;
  $("#dropzone").querySelector(".upload-icon").hidden = true;
  $("#dropzone").querySelector("b").textContent = selectedFile.name;
}
const dz = $("#dropzone");
dz.ondragover = e => { e.preventDefault(); dz.style.background = "#f0efff"; };
dz.ondragleave = () => dz.style.background = "";
dz.ondrop = e => {
  e.preventDefault(); dz.style.background = "";
  selectedFile = e.dataTransfer.files[0];
  if (selectedFile) { $("#imageInput").files = e.dataTransfer.files; showPreview(); }
};
$("#generate").onclick = async () => {
  if (!selectedFile) { $("#generateStatus").textContent = "先に教材の写真を選択してください。"; return; }
  const btn = $("#generate"); btn.disabled = true; btn.textContent = "生成中…";
  $("#generateStatus").textContent = "画像を読み取り、問題を作っています。";
  try {
    const fd = new FormData(); fd.append("image", selectedFile); fd.append("count", $("#count").value); fd.append("level", $("#level").value); fd.append("topic", $("#topic").value);
    const r = await fetch("/api/generate", {method:"POST", body:fd});
    const data = await r.json(); if (!r.ok) throw Error(data.error || "生成に失敗しました");
    draft = data.items || []; openReview(); $("#generateStatus").textContent = "問題を生成しました。内容を確認してください。";
  } catch (e) { $("#generateStatus").textContent = e.message; }
  finally { btn.disabled = false; btn.textContent = "✦ AIで問題を生成する"; }
};

function startStudy(id) {
  currentDeck = decks.find(d => d.id === id);
  if (!currentDeck || !currentDeck.items?.length) return;
  cardIndex = 0; go("study"); renderCard();
}
function renderCard() {
  if (!currentDeck) return;
  const x = currentDeck.items[cardIndex];
  $("#studyDeckName").textContent = currentDeck.name;
  $("#studyProgress").textContent = `${cardIndex+1} / ${currentDeck.items.length}`;
  $("#progressBar").style.width = ((cardIndex+1)/currentDeck.items.length*100) + "%";
  $("#cardQuestion").textContent = x.question;
  $("#cardAnswer").textContent = x.answer;
  $("#cardExplanation").textContent = x.explanation || "";
  $("#answerArea").hidden = true; $("#showAnswer").hidden = false; $("#gradeArea").hidden = true;
  $("#redSheetCover").hidden = true; $("#toggleRedSheet").hidden = true; $("#toggleRedSheet").textContent = "▰ 赤シートをかける";
  $("#cardQuestion").classList.remove("session-complete");
}
$("#showAnswer").onclick = () => {
  $("#answerArea").hidden = false; $("#showAnswer").hidden = true; $("#gradeArea").hidden = false; $("#toggleRedSheet").hidden = false;
};
$("#toggleRedSheet").onclick = () => {
  const covered = $("#redSheetCover").hidden;
  $("#redSheetCover").hidden = !covered;
  $("#toggleRedSheet").textContent = covered ? "▱ 赤シートを外す" : "▰ 赤シートをかける";
};
document.querySelectorAll("[data-grade]").forEach(b => b.onclick = () => {
  if (!currentDeck) return;
  currentDeck.items[cardIndex].mastered = b.dataset.grade === "known";
  save(); renderStats();
  if (cardIndex < currentDeck.items.length - 1) { cardIndex++; renderCard(); }
  else {
    $("#cardQuestion").textContent = "この問題集を1周しました！";
    $("#cardQuestion").classList.add("session-complete");
    $("#answerArea").hidden = true; $("#showAnswer").hidden = true; $("#gradeArea").hidden = true; $("#toggleRedSheet").hidden = true;
  }
});
$("#prevCard").onclick = () => { if (currentDeck && cardIndex > 0) { cardIndex--; renderCard(); } };
$("#nextCard").onclick = () => { if (currentDeck && cardIndex < currentDeck.items.length - 1) { cardIndex++; renderCard(); } };
renderHome();
