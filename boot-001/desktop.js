"use strict";
const $ = s => document.querySelector(s);
const desk = $("#desk"), statusLine = $("#status"), errorBox = $("#error");
const key = "webjects.launch";
if (location.hash) {
  sessionStorage.setItem(key, location.hash.slice(1));
  history.replaceState(null, "", "/");
}
const token = sessionStorage.getItem(key);
const editorPath = "desktop.workspace.editor";
const outputPath = "desktop.workspace.output";
const executePath = "desktop.workspace.execute";
const printPath = "desktop.workspace.evaluate";
const modifier = /Mac/.test(navigator.platform) ? "⌘" : "Ctrl ";
let busy = false, editor, approval;
const inputs = new Map();
$("#help").onclick = () => $("dialog").showModal();

function add(parent, tag, text = "", className = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}

function codeArea(box, field) {
  const frame = add(box, "div", "", "frame");
  const numbers = add(frame, "pre", "", "numbers");
  const highlight = add(frame, "pre", "", "highlight");
  numbers.ariaHidden = highlight.ariaHidden = "true";
  editor = add(frame, "textarea");
  editor.spellcheck = false;
  editor.wrap = "off";
  editor.autocapitalize = "off";
  editor.value = field.value;
  const footer = add(box, "div", "", "position");
  const where = add(footer, "span");
  add(footer, "span", "Python");
  const position = () => {
    const lines = editor.value.slice(0, editor.selectionStart).split("\n");
    where.textContent = "Ln " + lines.length + "   Col " + (lines.at(-1).length + 1);
  };
  editor.onscroll = () => {
    numbers.scrollTop = highlight.scrollTop = editor.scrollTop;
    highlight.scrollLeft = editor.scrollLeft;
  };
  editor.oninput = () => {
    const lines = editor.value.split("\n");
    numbers.textContent = lines.map((_, i) => i + 1).join("\n") + "\n ";
    highlight.replaceChildren();
    const pattern = /(#.*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\b(?:print|def|return|if|else|class|import|from|for|in|True|False|None)\b)/g;
    editor.value.split(pattern).forEach((chunk, i) => {
      if (!(i % 2)) highlight.append(chunk);
      else add(highlight, "span", chunk, chunk.startsWith("#") ? "comment" :
               /^["']/.test(chunk) ? "string" : "keyword");
    });
    highlight.append("\n");
    editor.onscroll();
    position();
  };
  editor.oninput();
  editor.onselect = editor.onkeyup = editor.onclick = position;
  editor.onkeydown = e => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send(e.shiftKey ? printPath : executePath);
    }
  };
  return editor;
}

function paint(node, parent) {
  if (node.kind === "panel") {
    const panel = add(parent, "section");
    const heading = add(panel, "h2", node.label);
    add(heading, "span", "", "rule");
    let tools;
    for (const child of node.children) {
      if (child.kind === "button") {
        tools ||= add(panel, "div", "", "tools");
        const button = add(tools, "button", "", child.path === executePath ? "primary" : "");
        if (child.path === executePath) add(button, "span", "▶", "play");
        add(button, "span", child.label);
        if ([executePath, printPath].includes(child.path)) {
          add(button, "kbd", modifier + (child.path === printPath ? "⇧" : "") + "↵");
        }
        button.onclick = () => send(child.path);
      } else {
        if (tools && node.path === "desktop.workspace") {
          const label = add(tools, "label");
          approval = add(label, "input");
          approval.type = "checkbox";
          label.append("Trust method edits");
        }
        tools = null;
        paint(child, panel);
      }
    }
  } else if (node.kind === "text") {
    if (node.path === editorPath) {
      const area = codeArea(parent, node);
      area.setAttribute("aria-label", node.label);
      inputs.set(node.path, area);
    } else {
      const box = add(parent, "div", "", node.path === outputPath ? "transcript" : "field");
      const title = add(box, "label", node.label);
      const area = add(box, "textarea");
      area.id = node.path;
      title.htmlFor = node.path;
      area.readOnly = node.readonly;
      area.spellcheck = false;
      area.value = node.value;
      if (!area.readOnly) inputs.set(node.path, area);
      if (node.path === outputPath) {
        area.setAttribute("aria-live", "polite");
        const copy = add(title, "button", "Copy");
        copy.onclick = async e => {
          e.preventDefault();
          try { await navigator.clipboard.writeText(area.value); copy.textContent = "Copied"; }
          catch { area.select(); copy.textContent = "Selected"; }
          setTimeout(() => copy.textContent = "Copy", 1500);
        };
      }
    }
  }
}

async function send(sender) {
  if (busy) return;
  const current = editor;
  const start = current?.selectionStart, end = current?.selectionEnd;
  const message = sender ? {sender, approve: !!approval?.checked,
    selection: current?.value.slice(start, end) || "",
    inputs: Object.fromEntries([...inputs].map(([path, el]) => [path, el.value]))} : null;
  if (approval) approval.checked = false;
  busy = true;
  desk.inert = true;
  errorBox.hidden = true;
  statusLine.textContent = sender ? "Running" : "Connecting";
  try {
    if (!token) throw Error("Use the private URL printed by the Webjects launcher.");
    const res = await fetch("/event", {method:"POST", headers:{
      "Authorization": "Bearer " + token, "Content-Type":"application/json"},
      body: JSON.stringify(message)});
    if (!res.ok) throw Error("Request failed (" + res.status + "). Check the current launch URL.");
    const {view, error} = await res.json();
    if (error) throw Error(error);
    const layout = document.createDocumentFragment();
    inputs.clear();
    editor = approval = null;
    $("#brand").textContent = view.label;
    view.children.forEach(child => paint(child, layout));
    desk.replaceChildren(layout);
    desk.inert = false;
    if (current && editor) {
      editor.focus({preventScroll:true});
      editor.setSelectionRange(start, end);
      editor.scrollTop = current.scrollTop;
      editor.onscroll();
    }
    statusLine.textContent = "Local";
  } catch (error) {
    statusLine.textContent = "Error";
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({block:"nearest"});
    errorBox.scrollTop = errorBox.scrollHeight;
  } finally {
    desk.inert = busy = false;
  }
}
send();

// This tool uses the image's inspectObject method and leaves the live editor intact.
const inspector = $("#inspector");
const filterFields = $("#filter-fields");
const details = $(".object-details");
let trail = [], inspected, requestID = 0;

function showFields() {
  details.replaceChildren();
  const query = filterFields.value.toLowerCase();
  for (const row of inspected.rows) {
    if (![row.label, row.kind, row.origin].join(" ").toLowerCase().includes(query)) continue;
    const item = add(details, "button", "", "object-field");
    add(item, "span", row.label, "object-key");
    add(item, "span", row.kind, "object-kind");
    add(item, "span", row.preview || row.identity || "—", "object-preview");
    if (row.origin) add(item, "small", "From " + row.origin, "object-origin");
    item.onclick = () => inspectPath([...trail, row]);
  }
  if (!details.children.length) {
    if (inspected.rows.length) add(details, "p", "No matching fields.");
    else if (inspected.identity && !inspected.text) add(details, "p", "No stored fields.");
    else add(details, "pre", inspected.text || '""');
  }
}

async function inspectPath(next) {
  const id = ++requestID;
  const crumbs = $("#inspector nav");
  crumbs.replaceChildren();
  const root = add(crumbs, "button", "Image");
  root.onclick = () => inspectPath([]);
  next.forEach((row, index) => {
    add(crumbs, "span", "›");
    add(crumbs, "button", row.label).onclick = () => inspectPath(next.slice(0,index+1));
  });
  trail = next;
  filterFields.value = "";
  filterFields.hidden = true;
  details.textContent = "Reading…";
  const info = $(".object-info");
  info.textContent = "";
  try {
    const response = await fetch("/event", {method:"POST", headers:{
      Authorization:"Bearer " + token, "Content-Type":"application/json"},
      body:JSON.stringify({inspect:next.map(row => row.key)})});
    if (!response.ok) throw Error("Session unavailable. Sign in again.");
    const {view, error} = await response.json();
    if (id !== requestID) return;
    if (error) throw Error(error.split("\n").filter(Boolean).pop());
    inspected = view;
    const label = view.kind === "Class" ? view.text + " class" : view.kind;
    add(info, "strong", label);
    if (view.identity) add(info, "code", view.identity);
    if (view.rows.length) add(info, "span", view.rows.length + " fields");
    filterFields.hidden = !view.rows.length;
    showFields();
    details.scrollTop = 0;
    crumbs.scrollLeft = crumbs.scrollWidth;
    statusLine.textContent = "Local";
  } catch (error) {
    if (id === requestID) details.textContent = error.message;
  }
}
filterFields.oninput = showFields;
$("#inspect").onclick = () => { inspector.showModal(); inspectPath([]); };
$("#close-inspector").onclick = () => inspector.close();
$("#refresh-object").onclick = () => inspectPath(trail);
inspector.onclose = () => { ++requestID; editor?.focus({preventScroll:true}); };
