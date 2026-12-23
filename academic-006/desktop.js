"use strict";
const $ = s => document.querySelector(s);
const desk = $("#desk"), statusLine = $("#status"), errorBox = $("#error");
const hosted = window.hostedDesktop;
const key = "webjects.launch";
if (!hosted && location.hash) {
  sessionStorage.setItem(key, location.hash.slice(1));
  history.replaceState(null, "", "/");
}
const token = hosted ? null : sessionStorage.getItem(key);
const requestEvent = hosted ? hosted.event : fetch.bind(window);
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
  editor.defaultValue = field.value;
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
      area.defaultValue = node.value;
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
  const drafts = sender ? [] : [...inputs].filter(([, el]) => el.value !== el.defaultValue)
    .map(([path, el]) => [path, el.value]);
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
    if (!hosted && !token) throw Error("Use the private URL printed by the Webjects launcher.");
    const res = await requestEvent("/event", {method:"POST", headers:{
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
    for (const [path, draft] of drafts) {
      const area = inputs.get(path);
      if (area) {
        area.value = draft;
        area.oninput?.();
      }
    }
    desk.replaceChildren(layout);
    desk.inert = false;
    if (current && editor) {
      editor.focus({preventScroll:true});
      editor.setSelectionRange(start, end);
      editor.scrollTop = current.scrollTop;
      editor.onscroll();
    }
    statusLine.textContent = hosted ? "Developer Mode" : "Local";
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
let trail = [], inspected, requestID = 0, changed = false;
const backObject = $("#back-object");
const levels = [];

let active = null;

async function objectRequest(path, changes = {}) {
  if (hosted?.live) return hosted.inspect(path.map(row=>row.key));
  const response = await requestEvent("/event", {method:"POST", headers:{
    Authorization:"Bearer " + token, "Content-Type":"application/json"},
    body:JSON.stringify({inspect:path.map(row => row.key), ...changes})});
  if (!response.ok) throw Error("Request failed. Check your session and try again.");
  const {view, error} = await response.json();
  if (error) throw Error(error.split("\n").filter(Boolean).pop());
  return view;
}

function canLeave() {
  if (!active) return true;
  if (active.saving) return false;
  if (active.dirty()) {
    active.error.textContent = "Save or cancel this edit first.";
    active.input.focus();
    return false;
  }
  if (!filterFields.hidden) active.cancel();
  active = null;
  return true;
}

function showFields() {
  details.replaceChildren();
  const query = filterFields.value.toLowerCase();
  for (const row of inspected.rows) {
    if (![row.label, row.kind, row.origin, row.summary].join(" ").toLowerCase().includes(query)) continue;
    const item = add(details, "div", "", "object-field");
    const path = [...trail, row];
    add(item, "button", row.label, "object-key");
    add(item, "span", row.kind, "object-kind");
    const scalar = ["str","bool","int","float"].includes(row.kind);
    const preview = add(item, scalar ? "button" : "span",
      row.summary || row.preview || row.identity || (row.kind === "str" ? '""' : "—"), "object-preview");
    if (row.summary) preview.title = row.summary;
    if (row.origin) add(item, "small", "From " + row.origin, "object-origin");
    item.onclick = event => {
      if (!event.target.closest(".value-editor")) inspectPath(path);
    };
    if (row.deletion && !(contentFor(trail)?.keys.includes(row.key))) {
      const remove = add(item, "button", "Delete", "delete-member");
      remove.setAttribute("aria-label", "Delete " + row.label);
      remove.onclick = event => {
        event.stopPropagation();
        memberDialog(row.kind === "Method", row);
      };
    }
    if (scalar) {
      preview.title = "Open value";
      preview.onclick = async event => {
        event.stopPropagation();
        if (!canLeave()) return;
        const id = ++requestID;
        try {
          const view = await objectRequest(path);
          if (id !== requestID || !item.isConnected) return;
          if (!view.edit || view.kind !== row.kind) return inspectPath(path);
          preview.hidden = true;
          editValue(view, path, item, preview);
        } catch (error) {
          if (id === requestID) add(item, "small", error.message, "object-origin");
        }
      };
    }
  }
  if (!details.children.length) {
    if (inspected.rows.length) add(details, "p", "No matching fields.");
    else if (inspected.edit) editValue(inspected, trail, details);
    else if (inspected.identity && !inspected.text) add(details, "p", "No stored fields.");
    else add(details, "pre", inspected.text || '""');
  }
}

async function inspectPath(next, saved = false) {
  if (!canLeave()) return;
  const id = ++requestID;
  const here = {filter:filterFields.value, scroll:details.scrollTop};
  if (next.length > trail.length) levels[trail.length] = here;
  const restore = next.length === trail.length ? here : levels[next.length];
  levels.length = next.length;
  const destination = !next.length ? "Workspace" : next.length === 1 ? "Image" : next.at(-2).label;
  backObject.lastElementChild.textContent = "Back to " + destination;
  backObject.title = "Back to " + destination + " (Esc)";
  const crumbs = $("#inspector nav");
  crumbs.replaceChildren();
  const root = add(crumbs, "button", hosted?.live ? "Live image · read only" : "Image");
  root.onclick = () => inspectPath([]);
  next.forEach((row, index) => {
    add(crumbs, "span", "›");
    add(crumbs, "button", row.label).onclick = () => inspectPath(next.slice(0,index+1));
  });
  trail = next;
  filterFields.value = restore?.filter ?? "";
  filterFields.hidden = true;
  details.textContent = "Reading…";
  const info = $(".object-info");
  info.textContent = "";
  try {
    const view = await objectRequest(next);
    if (id !== requestID) return;
    inspected = view;
    add(info, "strong", view.kind === "Class" ? view.text + " class" : view.kind);
    if (saved && view.kind !== "Method") add(info, "span", "Saved", "saved");
    if (view.identity) add(info, "code", view.identity);
    if (view.rows.length) add(info, "span", view.rows.length + " fields");
    if (view.writable) {
      const actions = add(info, "div", "", "member-actions");
      add(actions, "button", "New field").onclick = () => memberDialog(false);
      add(actions, "button", "New method").onclick = () => memberDialog(true);
    }
    const component = contentFor(next);
    if (!hosted?.live && component) {
      add(info,"button","Preview privately","primary").onclick=()=>previewContent(component);
      add(info,"small","Private edits · Character limits for "+component.keys.map(k=>k+" "+({heading:120,summary:240,message:3000})[k]).join(", "));
    }
    filterFields.hidden = !view.rows.length;
    showFields();
    details.scrollTop = restore?.scroll ?? 0;
    crumbs.scrollLeft = crumbs.scrollWidth;
    statusLine.textContent = hosted ? "Developer Mode" : "Local";
  } catch (error) {
    if (id === requestID) details.textContent = error.message;
  }
}

function readyToSaveMethod(area, trust, error) {
  if (area.getAttribute("aria-invalid") === "true") {
    error.textContent = "Fix the marked error before saving.";
    area.closest(".method-code").nextElementSibling.querySelector("button")?.click();
    return false;
  }
  if (!trust.checked) {
    error.textContent = "Review the latest code, then check the trust box above.";
    trust.focus({preventScroll:true});
    error.scrollIntoView({block:"nearest"});
    return false;
  }
  return true;
}

function editValue(view, path, parent, preview) {
  const box = $("#edit-template").content.firstElementChild.cloneNode(true);
  parent.append(box);
  const method = view.kind === "Method", boolean = view.kind === "bool";
  const multiline = method || (contentFor(path.slice(0,-1)) && path.at(-1).key==="message") || /[\r\n]/.test(view.text) || view.text.length > 80;
  const input = document.createElement(boolean ? "select" : multiline ? "textarea" : "input");
  const trust = $("#trust-source"), save = $("#save-edit"), cancel = $("#cancel-edit");
  const error = $("#edit-error");
  const {origin, revision} = view.edit;
  const scope = box.querySelector(".edit-scope");
  scope.textContent = origin ? "Changes " + origin + " for all objects that inherit it." :
    path[0].key === "classes" ? "Changes this class for all objects that use it." : "";
  scope.after(input);
  if (boolean) input.append(new Option("True"), new Option("False"));
  else if (!multiline) input.type = "text";
  if (!multiline) box.classList.add("single");
  if (method) input.classList.add("source");
  input.id = "edit-text";
  input.setAttribute("aria-label", method ? "Method source" : "Value of " + path.at(-1).label);
  input.autocapitalize = "off";
  input.spellcheck = false;
  input.value = view.text;
  const initial = input.value;
  const repaint = method ? methodEditor(input) : null;
  $("#method-warning").hidden = !method;
  const hint = box.querySelector("small");
  const shortcut = (multiline ? modifier + "S" : "Enter") + " saves · Esc cancels";
  hint.setAttribute("role", "status");
  filterFields.disabled = !!preview;
  const edit = active = {input, error, dirty:() => input.value !== initial, saving:false};
  function update() {
    const saved = method && !edit.dirty() && !edit.stale && !edit.unknown;
    save.disabled = edit.saving || (method && !edit.dirty());
    save.textContent = edit.saving ? "Saving…" : saved ? "Saved" : "Save";
    save.classList.toggle("is-saved", saved);
    hint.textContent = edit.stale ? "Changed in the image. Copy any draft before refreshing." :
      edit.unknown ? "Could not verify the saved version." :
      saved ? "Edit the source or docstring to make changes" :
      !edit.dirty() ? "No changes" :
      method && !trust.checked ? "Unsaved · Check the trust box after your last edit" : shortcut;
  }
  if (method) edit.compare = async () => {
    try {
      const latest = await objectRequest(path);
      if (active !== edit || edit.saving) return;
      edit.unknown = false;
      edit.stale = latest.edit?.revision !== revision;
      update();
    } catch {
      if (active === edit) { edit.unknown = true; update(); }
    }
  };
  input.oninput = () => {
    trust.checked = false;
    error.textContent = "";
    $(".object-info .saved")?.remove();
    update();
  };
  trust.onchange = () => { error.textContent = ""; update(); };
  update();
  edit.cancel = cancel.onclick = () => {
    if (edit.saving) return;
    input.value = initial;
    repaint?.();
    trust.checked = false;
    error.textContent = "";
    update();
    if (preview) {
      active = null;
      box.remove();
      filterFields.disabled = preview.hidden = false;
      preview.focus({preventScroll:true});
    } else input.focus();
  };
  edit.commit = save.onclick = async () => {
    if (edit.saving) return;
    if (!edit.dirty()) {
      hint.textContent = "No changes to save.";
      return;
    }
    if (method && !readyToSaveMethod(input, trust, error)) return;
    error.textContent = "";
    input.disabled = trust.disabled = cancel.disabled = edit.saving = true;
    update();
    try {
      const result = await objectRequest(path, {edit:input.value, revision, approve:method && trust.checked});
      if (!result.saved) throw Error("Save was not confirmed. Refresh to check the value.");
      changed = true;
      active = null;
      filterFields.disabled = false;
      await inspectPath(trail, true);
    } catch (e) {
      error.textContent = e.message;
      input.disabled = trust.disabled = cancel.disabled = edit.saving = false;
      edit.compare?.();
      update();
      input.focus();
    }
  };
  input.onkeydown = e => {
    if (e.key === "Enter" && !multiline && !e.isComposing) {
      e.preventDefault();
      edit.commit();
    }
  };
  input.focus();
  if (!boolean && !multiline) input.select();
}

window.addEventListener("focus", () => {
  if (inspector.open) active?.compare?.();
});
filterFields.oninput = showFields;
$("#inspect").onclick = () => { if (hosted) hosted.live=false; inspector.showModal(); inspectPath([]); };
if (hosted) {
  const liveButton = $("#site-open");
  liveButton.textContent = "Live image";
  liveButton.onclick = () => { hosted.live=true; inspector.showModal(); inspectPath([]); };
  $("#inspect").textContent="Inspect workspace";
}
function goBack() {
  if (trail.length) inspectPath(trail.slice(0,-1));
  else if (canLeave()) inspector.close();
}
backObject.onclick = goBack;
$("#refresh-object").onclick = () => inspectPath(trail);
inspector.onkeydown = e => {
  if (!active || e.isComposing) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    active.commit();
  } else if (e.key === "Escape" && (active.dirty() || !filterFields.hidden || active.saving)) {
    e.preventDefault();
    active.cancel();
  }
};
inspector.oncancel = event => {
  event.preventDefault();
  if (active && (active.dirty() || active.saving || !filterFields.hidden)) active.cancel();
  else goBack();
};
inspector.onclose = () => {
  ++requestID;
  active = null;
  trail = [];
  levels.length = 0;
  filterFields.value = "";
  details.scrollTop = 0;
  filterFields.disabled = false;
  if (changed) {
    changed = false;
    send();
  } else editor?.focus({preventScroll:true});
};

function memberDialog(method, row = null) {
  if (!canLeave()) return;
  ++requestID;
  const dialog = $("#member-dialog"), form = $("#member-form");
  const name = $("#member-name"), kind = $("#member-kind"), value = $("#member-value");
  const trust = $("#member-trust"), toggle = $("#member-bool");
  const submit = $("#member-submit"), cancel = $("#member-cancel"), error = $("#member-error");
  const noun = method ? "method" : "field";
  const verb = row ? "Delete" : "Create";
  const parent = inspected.identity;
  const path = trail.slice();
  form.reset();
  error.textContent = "";
  $("#member-title").textContent = verb + " " + noun + (row ? " “" + row.label + "”?" : "");
  $("#member-location").textContent = ["Image", ...path.map(part => part.label)].join(" › ") +
    (inspected.kind === "Class" ? " · Affects all objects that inherit from " + inspected.text + "." : "");
  $("#member-create").hidden = !!row;
  $("#member-delete").hidden = !row;
  $("#member-delete pre").textContent = row ? row.preview + (row.preview.length === 120 ? "…" : "") : "";
  $("#kind-label").hidden = method;
  $("#member-warning").hidden = !method;
  $("#value-label label").textContent = method ? "Python source" : "Initial value";
  value.classList.toggle("source", method);
  submit.textContent = verb + " " + noun;
  submit.className = row ? "danger" : "primary";
  let saving = false, custom = false;
  function update() {
    const boolean = !method && kind.value === "bool";
    $("#bool-label").hidden = !boolean;
    $("#value-label").hidden = boolean;
    submit.disabled = saving;
  }
  const repaint = method && !row ? methodEditor(value) : null;
  function draft() {
    if (method && !custom) {
      value.value = "def " + (name.value.trim() || "method") + "(self):\n  pass\n";
      repaint?.();
    }
    trust.checked = false;
    error.textContent = "";
    update();
  }
  name.oninput = draft;
  value.oninput = () => { custom = true; draft(); };
  trust.onchange = kind.onchange = () => { error.textContent = ""; update(); };
  draft();
  dialog.onclose = () => repaint?.dispose();
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  dialog.onkeydown = event => {
    if (!row && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (!submit.disabled) form.requestSubmit();
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const key = row ? row.key : name.value.trim();
    if (!row && !key) {
      error.textContent = "Enter a name for the " + noun + ".";
      name.focus();
      return;
    }
    if (!row && method && !readyToSaveMethod(value, trust, error)) return;
    error.textContent = "";
    const body = row ? {operation:"delete", parent, name:key, revision:row.deletion} :
      {operation:"create", parent, name:key, kind:method ? "Method" : kind.value,
       value:!method && kind.value === "bool" ? toggle.value : value.value, approve:method && trust.checked};
    saving = true;
    for (const el of form.elements) el.disabled = true;
    try {
      const response = await objectRequest(path, body);
      if (!response.saved) throw Error("Change was not confirmed. Refresh the Inspector.");
      changed = true;
      dialog.close();
      if (!row) filterFields.value = "";
      await inspectPath(path, true);
      if (!row) {
        const item = [...details.querySelectorAll(".object-key")].find(el => el.textContent === key);
        item?.focus();
      }
    } catch (e) {
      error.textContent = e.message;
    } finally {
      saving = false;
      for (const el of form.elements) el.disabled = false;
      update();
    }
  };
  dialog.showModal();
  (row ? cancel : name).focus();
}

function addDocstring(area) {
  const dialog = $("#doc-dialog"), draft = $("#doc-text");
  const apply = $("#apply-doc"), cancel = $("#cancel-doc");
  const error = $("#doc-error"), source = area.value;
  draft.value = "";
  error.textContent = "";
  function update() {
    apply.disabled = !draft.value.trim();
  }
  draft.oninput = update;
  update();
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (cancel.disabled) event.preventDefault(); };
  async function rewrite(docEdit) {
    if (cancel.disabled) return;
    apply.disabled = cancel.disabled = draft.disabled = true;
    try {
      const result = await objectRequest([], {checkMethod:source, documentation:true, docEdit});
      if (!result.ok || typeof result.source !== "string") throw Error(result.message || "Check the method source.");
      if (area.value !== source) throw Error("The source changed. Reopen the docstring editor.");
      dialog.close();
      area.focus();
      area.select();
      if (!document.execCommand("insertText", false, result.source)) {
        area.value = result.source;
        area.dispatchEvent(new Event("input", {bubbles:true}));
      }
      area.setSelectionRange(0,0);
      area.scrollTop = area.scrollLeft = 0;
    } catch (e) {
      error.textContent = e.message;
    } finally {
      cancel.disabled = draft.disabled = false;
      update();
    }
  }
  apply.onclick = () => rewrite(draft.value);
  dialog.showModal();
  draft.focus();
}

// Keep the native text control for selection, undo, accessibility and IME input.
function methodEditor(area) {
  const frame = document.createElement("div");
  frame.className = "method-code";
  area.before(frame);
  const gutter = add(frame, "div", "", "method-gutter");
  const numbers = add(gutter, "div", "", "method-lines");
  numbers.setAttribute("aria-hidden", "true");
  const marker = add(gutter, "button", "!", "method-marker");
  marker.type = "button";
  marker.tabIndex = -1;
  const indicator = add(frame, "div", "", "method-indicator");
  indicator.setAttribute("aria-hidden", "true");
  const underline = add(indicator, "span");
  const layer = add(frame, "div", "", "method-colors");
  layer.setAttribute("aria-hidden", "true");
  frame.append(area);
  const status = document.createElement("div");
  status.className = "method-check";
  status.id = area.id + "-check";
  status.setAttribute("role", "status");
  frame.after(status);
  const docs = document.createElement("div");
  docs.className = "method-doc";
  frame.before(docs);
  const preview = add(docs, "details");
  const summary = add(preview, "summary");
  const body = add(preview, "div");
  const action = add(docs, "button", "Add docstring");
  action.type = "button";
  action.onclick = () => addDocstring(area);
  action.hidden = preview.hidden = true;
  area.setAttribute("aria-describedby", status.id);
  let checkTimer, checkRequest, checkVersion = 0, lineCount = 0;
  const lineHeight = parseFloat(getComputedStyle(area).lineHeight);
  area.wrap = "off";
  area.autocomplete = "off";
  area.setAttribute("autocorrect", "off");
  const sync = () => {
    numbers.style.transform = "translateY(" + -area.scrollTop + "px)";
    marker.style.transform = indicator.style.transform = numbers.style.transform;
    underline.style.transform = "translateX(" + -area.scrollLeft + "px)";
    layer.scrollTop = area.scrollTop;
    layer.scrollLeft = area.scrollLeft;
  };
  let timer, request, previous = "", runs = [], disposed = false;
  const paint = parts => {
    const fragment = document.createDocumentFragment();
    for (const [group, text] of parts) {
      if (group) add(fragment, "span", text).dataset.vim = group;
      else fragment.append(text);
    }
    fragment.append("\n ");
    layer.replaceChildren(fragment);
    sync();
  };
  function checkDraft(source) {
    clearTimeout(checkTimer);
    checkRequest?.abort();
    const version = ++checkVersion;
    const lines = source.split("\n");
    if (lines.length !== lineCount) {
      lineCount = lines.length;
      numbers.textContent = lines.map((_, i) => i+1).join("\n");
      frame.style.setProperty("--gutter", (String(lineCount).length + 3) + "ch");
    }
    area.removeAttribute("aria-invalid");
    marker.hidden = indicator.hidden = true;
    status.classList.remove("invalid");
    status.textContent = "Checking…";
    action.disabled = true;
    checkTimer = setTimeout(async () => {
      if (!frame.isConnected || disposed || !area.closest("dialog[open]")) return;
      checkRequest = new AbortController();
      try {
        const response = await requestEvent("/event", {method:"POST", signal:checkRequest.signal,
          headers:{Authorization:"Bearer " + token, "Content-Type":"application/json"},
          body:JSON.stringify({checkMethod:source, documentation:true})});
        const {view} = await response.json();
        if (disposed || version !== checkVersion || !frame.isConnected) return;
        if (view?.ok === true) {
          status.textContent = "Syntax OK";
          const doc = view.doc ?? null;
          preview.hidden = doc === null;
          summary.textContent = doc?.split("\n")[0] || "Docstring";
          body.textContent = doc || "Empty docstring";
          action.hidden = doc !== null;
          action.disabled = false;
          return;
        }
        action.hidden = preview.hidden = true;
        if (view?.ok !== false) throw Error("No syntax result");
        const {line, column, message} = view;
        // Python counts Unicode characters. Selection offsets in the browser use UTF-16.
        const prefix = Array.from(lines[line-1]).slice(0,column-1).join("");
        const offset = lines.slice(0,line-1).reduce((n, s) => n+s.length+1, 0) + prefix.length;
        const label = "Line " + line + ", column " + column + " · " + message;
        area.setAttribute("aria-invalid", "true");
        marker.style.top = indicator.style.top = (10 + (line-1)*lineHeight) + "px";
        marker.setAttribute("aria-label", label);
        marker.title = label;
        marker.hidden = indicator.hidden = false;
        underline.textContent = prefix;
        status.replaceChildren();
        status.classList.add("invalid");
        const jump = add(status, "button", label);
        jump.type = "button";
        jump.onclick = marker.onclick = () => {
          area.focus({preventScroll:true});
          area.setSelectionRange(offset, offset);
          area.scrollTop = (line-0.5)*lineHeight - area.clientHeight/2 + 10;
          area.scrollLeft = Math.max(0, underline.offsetWidth - area.clientWidth/2);
          sync();
          area.scrollIntoView({block:"nearest"});
        };
        sync();
      } catch (error) {
        if (version === checkVersion && !disposed && error.name !== "AbortError")
          status.textContent = "Live check unavailable. Saving still validates the method.";
      }
    }, 500);
  }
  function refresh() {
    clearTimeout(timer);
    request?.abort();
    const source = area.value;
    checkDraft(source);
    // Keep colors on unchanged text between keystrokes and Vim's response.
    let left = 0, right = 0;
    while (left < source.length && source[left] === previous[left]) left++;
    while (right < Math.min(source.length, previous.length) - left &&
           source.at(-right-1) === previous.at(-right-1)) right++;
    const before = [], after = [];
    let offset = 0;
    for (const [group, text] of runs) {
      if (offset < left) before.push([group, text.slice(0, left-offset)]);
      if (offset + text.length > previous.length - right)
        after.push([group, text.slice(Math.max(0, previous.length-right-offset))]);
      offset += text.length;
    }
    paint([...before, ["", source.slice(left, source.length-right)], ...after]);
    timer = setTimeout(async () => {
      if (!frame.isConnected || disposed) return;
      request = new AbortController();
      try {
        const response = await requestEvent("/event", {method:"POST", signal:request.signal,
          headers:{Authorization:"Bearer " + token, "Content-Type":"application/json"},
          body:JSON.stringify({highlightPython:source})});
        const {view} = await response.json();
        if (disposed || area.value !== source || !frame.isConnected) return;
        if (!Array.isArray(view) || view.map(run => run[1]).join("") !== source)
          throw Error("Vim unavailable");
        previous = source;
        runs = view;
        paint(runs);
        frame.classList.remove("plain");
      } catch (e) {
        if (e.name !== "AbortError" && area.value === source) frame.classList.add("plain");
      }
    }, 125);
  }
  area.addEventListener("input", refresh);
  area.addEventListener("keydown", indentMethod);
  area.addEventListener("scroll", sync);
  refresh.dispose = () => {
    disposed = true;
    clearTimeout(checkTimer);
    checkRequest?.abort();
    status.remove();
    docs.remove();
    area.removeAttribute("aria-describedby");
    area.removeAttribute("aria-invalid");
    clearTimeout(timer);
    request?.abort();
    area.removeEventListener("input", refresh);
    area.removeEventListener("keydown", indentMethod);
    area.removeEventListener("scroll", sync);
    area.wrap = "soft";
    frame.replaceWith(area);
  };
  refresh();
  return refresh;
}

function indentMethod(event) {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
  const area = event.currentTarget, source = area.value;
  const start = area.selectionStart, end = area.selectionEnd;
  const line = source.slice(0,start).lastIndexOf("\n") + 1;
  const prefix = source.slice(line, start);
  const indent = prefix.match(/^[ \t]*/)[0];
  function replace(a, b, text) {
    event.preventDefault();
    area.setSelectionRange(a, b);
    // Native insertion keeps edits in the browser's undo history.
    if (!document.execCommand(text ? "insertText" : "delete", false, text)) {
      area.setRangeText(text, a, b, "end");
      area.dispatchEvent(new Event("input", {bubbles:true}));
    }
  }
  if (event.key === "Enter") {
    const block = /[:([{]\s*(?:#.*)?$/.test(prefix) && !prefix.trimStart().startsWith("#");
    replace(start, end, "\n" + indent + (block ? "  " : ""));
  } else if (event.key === "Backspace" && start === end && /^ +$/.test(prefix)) {
    replace(start - (prefix.length % 2 || 2), end, "");
  } else if (event.key === "Tab") {
    if (start === end && !event.shiftKey) {
      replace(start, end, "  ");
      return;
    }
    const selected = source.slice(line, end);
    const rows = selected.split("\n");
    const shifted = rows.map((row, i) => {
      if (!row && i === rows.length-1 && end > start) return row;
      return event.shiftKey ? row.replace(/^( {1,2}|\t)/, "") : "  " + row;
    });
    const text = shifted.join("\n");
    event.preventDefault();
    if (text === selected) return;
    replace(line, end, text);
    if (start !== end) area.setSelectionRange(line, line + text.length);
  }
}

// Owner-only page editor. Preview runs on a separate HTTPS origin.
(() => {
  const dialog = $("#publisher"), error = $("#site-error"), link = $("#site-link");
  const name = $("#site-name"), title = $("#site-title"), slug = $("#site-slug");
  const body = $("#site-body"), included = $("#site-included");
  let site, current, dirty = false, waiting = false;
  function update() {
    $("#site-save").disabled = $("#site-reset").disabled = waiting || !dirty;
    $("#site-preview").disabled = $("#site-download").disabled = waiting || dirty || !site;
    $("#site-state").textContent = waiting ? "Working…" : dirty ? "Unsaved changes" : "Saved";
    if (dirty) link.hidden = true;
  }
  function show(page) {
    current = page;
    name.value = site.name;
    title.value = page?.title || "";
    slug.value = page?.slug || "";
    slug.readOnly = !!page;
    body.value = page?.body || "";
    included.checked = !!page?.included;
    included.disabled = page?.slug === "home";
    $("#site-pages").replaceChildren();
    for (const entry of site.pages) {
      const button = add($("#site-pages"), "button", entry.title);
      button.setAttribute("aria-current", String(entry === page));
      add(button, "small", (entry.slug === "home" ? "/" : "/" + entry.slug + "/") +
        (entry.included ? "" : " · Draft"));
      button.onclick = () => { if (canSwitch()) show(entry); };
    }
    $("#site-count").textContent = "Included pages · " + site.pages.filter(p => p.included).map(p => p.title).join(", ");
    error.textContent = "";
    dirty = !page;
    update();
  }
  function canSwitch() {
    if (dirty) error.textContent = "Save this page or discard the changes first.";
    return !dirty && !waiting;
  }
  async function run(action) {
    if (waiting) return;
    waiting = true;
    error.textContent = "";
    $("#site-editor").inert = $("#publisher aside").inert = true;
    for (const control of [name,title,slug,body,included]) control.readOnly = true;
    update();
    try { await action(); }
    catch (e) { error.textContent = e.message; }
    finally {
      waiting = false;
      $("#site-editor").inert = $("#publisher aside").inert = false;
      for (const control of [name,title,body]) control.readOnly = false;
      slug.readOnly = !!current;
      update();
    }
  }
  const command = website => objectRequest([], {website});
  if (!hosted) $("#site-open").onclick = () => run(async () => {
    dialog.showModal();
    link.hidden = true;
    site = await command({action:"read"});
    show(site.pages[0]);
  });
  for (const input of [name,title,slug,body,included]) input.oninput = () => {
    dirty = true;
    error.textContent = "";
    update();
  };
  $("#site-close").onclick = () => { if (canSwitch()) dialog.close(); };
  dialog.oncancel = e => { if (!canSwitch()) e.preventDefault(); };
  $("#site-new").onclick = () => { if (canSwitch()) { show(null); title.focus(); } };
  $("#site-reset").onclick = () => show(current || site.pages[0]);
  $("#site-save").onclick = () => run(async () => {
    const page = {title:title.value, slug:slug.value.trim(), body:body.value, included:included.checked};
    site = await command({action:"save", name:name.value, revision:site.revision, new:!current, page});
    show(site.pages.find(p => p.slug === page.slug));
  });
  $("#site-preview").onclick = () => release("preview");
  $("#site-download").onclick = () => release("download");
  function release(mode) {
    run(async () => {
      const response = await fetch("/website", {method:"POST", headers:{
        Authorization:"Bearer " + token, "Content-Type":"application/json"},
        body:JSON.stringify({mode, revision:site.revision})});
      if (!response.ok) throw Error(await response.text() || "Check your session and saved pages.");
      if (mode === "preview") {
        link.href = await response.json();
        link.hidden = false;
        link.focus();
      } else {
        const url = URL.createObjectURL(await response.blob());
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "website.zip";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    });
  }
})();

const components = new Map();
const previewDialog = $("#welcome-preview");
for (const button of document.querySelectorAll(".top [data-content]")) {
  const name = button.dataset.content;
  const path = ["application",name].map(key=>({key,label:key}));
  components.set(name,{name,path,keys:button.dataset.fields.split(" "),label:button.textContent});
  button.onclick = () => {
    if (hosted) hosted.live=false;
    inspector.showModal();
    inspectPath(path);
  };
}
function contentFor(path) {
  if (path.length===2 && path[0].key==="application") return components.get(path[1].key);
}
function contentCard(parent, page) {
  const section = add(parent,"section","","welcome-card");
  if (Object.hasOwn(page,"summary")) {
    add(section,"small",page.summary);
    const details = add(section,"details");
    details.open = true;
    add(details,"summary",page.heading);
    add(details,"p",page.message);
    return;
  }
  add(section,"h2",page.heading);
  add(section,"p",page.message);
}
async function previewContent({name,path,keys,label:componentLabel}) {
  if (!canLeave()) return;
  const body = $("#welcome-body");
  body.replaceChildren();
  const notice = add(body,"p","Reading saved fields…");
  notice.setAttribute("role","status");
  previewDialog.showModal();
  try {
    const draft = {};
    for (const key of keys) {
      const field = await objectRequest([...path,{key,label:key}]);
      if (field.kind!=="str") throw Error("All published fields must contain text.");
      draft[key] = field.text;
    }
    if (!previewDialog.open || !notice.isConnected) return;
    notice.textContent = componentLabel+" · Private preview of "+keys.join(", ")+". Only these fields will be published.";
    contentCard(body,draft);
    if (!hosted) return;
    const review = await hosted.content(name);
    if (!previewDialog.open || !notice.isConnected) return;
    const current = review.history[0];
    const same = keys.every(key=>current[key]===draft[key]);
    const actions = add(body,"div","","welcome-actions");
    const result = add(body,"p");
    result.setAttribute("role","alert");
    const revision = current.revision;
    const label = item => "Revision "+item.revision+" · "+item.actor+" · "+new Date(item.stamp*1000).toLocaleString();
    async function publish(fields) {
      const question = fields.restore ? "Restore revision "+fields.restore+" on the live site?" :
        "Publish "+componentLabel+" to the live site?";
      if (!confirm(question)) return;
      const controls = body.querySelectorAll("button");
      controls.forEach(b=>b.disabled=true);
      result.textContent="Publishing…";
      try {
        const saved = await hosted.content(name,{revision,...fields});
        if (!previewDialog.open || !notice.isConnected) return;
        body.replaceChildren();
        const success = add(body,"p","Live now · "+label(saved.history[0]));
        success.setAttribute("role","status");
        contentCard(body,saved.history[0]);
        add(body,"p","Visitors will see this on their next page load. Your private fields are unchanged.");
      } catch (e) {
        result.textContent=e.message;
        result.scrollIntoView({block:"nearest"});
      }
    }
    if (!review.canPublish) add(actions,"span","Publisher permission is required to go live.");
    else if (same) add(actions,"strong","Matches the live page");
    else add(actions,"button","Publish to live site","primary").onclick=()=>publish({draft});
    add(body,"strong","Live now · "+label(current));
    contentCard(body,current);
    if (review.history.length>1) {
      const history = add(body,"details");
      add(history,"summary","Earlier revisions");
      for (const item of review.history.slice(1)) {
        add(history,"p",label(item));
        contentCard(history,item);
        if (review.canPublish) add(history,"button","Restore revision "+item.revision).onclick=()=>publish({restore:item.revision});
      }
    }
  } catch(e) { notice.textContent=e.message; }
}

$("#welcome-back").onclick=()=>previewDialog.close();

// The hosted runtime authenticates each operation independently of the desktop.
(() => {
  const launch=$("#server-open"), panel=$("#server-panel"), body=$("#server-content");
  const note=$("#server-notice"), refresh=$("#server-refresh");
  let epoch=0, timer;
  async function api(operation) {
    if (hosted) return hosted.administer(operation);
    const response=await fetch("/server-admin",{method:"POST",redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(operation)});
    if (!response.ok) throw Error("Sign in as an image owner with account management access.");
    return response.json();
  }
  function clear() {
    epoch++;
    clearTimeout(timer);
    body.replaceChildren();
    note.textContent="";
  }
  panel.onclose=clear;
  $("#server-close").onclick=()=>panel.close();
  launch.onclick=()=>{panel.showModal(); load();};
  refresh.onclick=()=>load();
  if (!hosted) api({action:"status"}).then(()=>launch.hidden=false).catch(()=>{});
  function button(parent,label,fn) {
    const b=add(parent,"button",label);
    b.onclick=fn;
    return b;
  }
  function row(parent,title,description="") {
    const line=add(parent,"div","","server-row"), text=add(line,"div");
    add(text,"strong",title);
    if (description) add(text,"small",description);
    return line;
  }
  function bytes(n) {
    return n>=1073741824?(n/1073741824).toFixed(1)+" GiB":(n/1048576).toFixed(2)+" MiB";
  }
  function storage(parent,disks) {
    parent.replaceChildren();
    for(const disk of disks) {
      const line=row(parent,disk.name,bytes(disk.free)+" free of "+bytes(disk.total));
      line.dataset.level=disk.level;
      const meter=add(line,"meter");
      meter.max=disk.total;
      meter.value=disk.used;
      meter.setAttribute("aria-label",disk.name+" space used");
      if(disk.level!=="ok") add(line,"strong",disk.level==="critical"?"Critically low space":"Low space");
    }
  }
  async function load(operation={action:"status"}) {
    clear();
    const id=epoch;
    refresh.disabled=true;
    note.textContent=operation.action==="status"?"Checking server…":"Sending request…";
    try {
      const data=await api(operation);
      if (epoch!==id || !panel.open) return;
      if (data.review) {
        const release=data.review;
        note.textContent="Signature verified · Review expires in five minutes";
        row(body,data.current+" → "+release.name,"SHA-256 · "+release.sha256);
        add(body,"pre",release.notes);
        storage(add(body,"div"),data.disks);
        add(body,"p","Installation runs new application code, saves a recovery copy and briefly stops both services. If health checks fail, the server attempts to restore the previous version.");
        const controls=add(body,"div","","server-tabs");
        button(controls,"Cancel",()=>load());
        button(controls,"Approve and install",()=>{
          if(confirm("Install "+release.name+" on the live server now?"))
            load({action:"deploy",ticket:data.ticket,package:operation.package});
        });
        return;
      }
      if (data.accepted) {
        note.textContent="Request accepted. Services may briefly disconnect. Reopen this panel after sign-in to check the result.";
        timer=setTimeout(()=>load(),3000);
        return;
      }
      if (operation.action==="source") {
        note.textContent="Approved source snapshot · read only";
        button(body,"Back to overview",()=>load());
        add(body,"h3",data.name);
        add(body,"pre",data.text);
        return;
      }
      if (data.local) {
        note.textContent=data.saved?"Backup saved in "+data.saved:"Local HTTPS desktop · signed in";
        const line=row(body,data.image,(data.bytes/1048576).toFixed(2)+" MB · working image");
        button(line,"Create backup",()=>load({action:"backup"}));
        add(body,"p","Backups include this image’s accounts and method approvals. Use the Image Library to install or upgrade starters. Open the hosted site to manage services and releases.");
        return;
      }
      note.textContent=data.busy?"Maintenance in progress. Refresh for updates.":"Hosted server · "+data.release;
      if(data.disks) {
        const summary=add(body,"div");
        summary.setAttribute("aria-live","polite");
        storage(summary,data.disks);
        async function poll() {
          try {
            const update=await api({action:"storage"});
            if(epoch===id) storage(summary,update.disks);
          } catch { if(epoch===id) summary.textContent="Storage check unavailable. Refresh to retry."; }
          if(epoch===id) timer=setTimeout(poll,60000);
        }
        timer=setTimeout(poll,60000);
      }
      function action(line,label,verb,question,target) {
        const b=button(line,label,()=>{
          if (!confirm(question)) return;
          load({action:verb,ticket:data.ticket,...(target?{target}:{})});
        });
        b.disabled=data.busy;
      }
      const tabs=add(body,"div","","server-tabs");
      const content=add(body,"div");
      function tab(label,render) {
        const b=button(tabs,label,()=>{
          for(const t of tabs.children) t.setAttribute("aria-pressed",String(t===b));
          content.replaceChildren();
          render();
        });
        if (tabs.children.length===1) b.click();
      }
      tab("Overview",()=>{
        for (const item of data.services) row(content,item.name,item.state);
        action(row(content,"Restart services","Briefly interrupts the website and developer workspace."),"Restart","restart","Restart both Webjects services now?");
        add(content,"h3","Recent operations");
        if (!data.history.length) add(content,"p","No operations recorded yet.");
        for (const entry of data.history.slice(0,5)) row(content,entry.action+" · "+entry.result,entry.date+" · "+entry.actor+(entry.target?" · "+entry.target:""));
      });
      tab("Releases",()=>{
        if(data.signedUploads) {
          add(content,"h3","Deploy a signed release");
          const input=add(content,"input");
          input.type="file";
          input.accept=".wrelease";
          input.setAttribute("aria-label","Signed release");
          const review=button(content,"Verify and review",async()=>{
            const file=input.files[0];
            if(!file || file.size>900000) {
              note.textContent="Choose a signed .wrelease file up to 900,000 bytes.";
              return;
            }
            try {
              const bundle=JSON.parse(await file.text());
              if(epoch===id) load({action:"review",ticket:data.ticket,package:bundle});
            } catch { note.textContent="Unable to read this release file."; }
          });
          review.disabled=true;
          input.onchange=()=>review.disabled=data.busy||!input.files.length;
          add(content,"p","Select a .wrelease file signed on your development computer. Review does not change the website.");
        }
        add(content,"p","Approved starter and runtime bundles. A switch creates a recovery backup and restarts both services.");
        if (!data.releases.length) add(content,"p","No additional releases approved.");
        for (const release of data.releases) {
          action(row(content,release.name,release.digest),"Install","install","Install "+release.name+" and restart Webjects?",release.name);
        }
        if (data.previous) action(row(content,"Previous release",data.previous),"Roll back","rollback","Switch to "+data.previous+" and keep the current database?");
      });
      tab("Backups",()=>{
        action(row(content,"Live application database","Excludes sessions and private workspaces."),"Create backup","backup","Save a backup of the live application?");
        if(!data.backups.length) add(content,"p","No managed backups yet.");
        else add(content,"p","Showing up to 500 recent copies on this server. The newest copy of each release is protected. Restore requires the matching release.");
        for(const copy of data.backups) {
          const line=row(content,copy.date+" · "+copy.release,[copy.id,copy.size!=null?bytes(copy.size):"",copy.protected?"Protected":""].filter(Boolean).join(" · "));
          if(copy.size!=null) action(line,"Verify","verify","Check this backup against its saved checksum?",copy.id);
          if(copy.compatible!==false) action(line,"Restore","restore",
            "Replace live data, accounts and permissions with the "+copy.date+" backup? Later changes will remain only in a recovery backup. Everyone will be signed out.",copy.id);
          if(copy.protected===false) action(line,"Delete","delete","Permanently delete "+copy.release+" backup "+copy.id+"? This cannot be undone.",copy.id);
        }
      });
      tab("History",()=>{
        add(content,"h3","Deployment history");
        add(content,"p","Most recent 200 events, newest first. An accepted operation may still be running.");
        const list=add(content,"div");
        const render=all=>{
          list.replaceChildren();
          for(const entry of data.history) {
            if(!all&&!["deploy","install","rollback"].includes(entry.action)) continue;
            row(list,entry.action+" · "+entry.result,[entry.date,entry.actor,entry.from,entry.target].filter(Boolean).join(" · "));
          }
          if(!list.children.length) add(list,"p","No matching events.");
        };
        const filter=add(content,"div","","server-tabs");
        content.insertBefore(filter,list);
        button(filter,"Deployments",()=>render(false));
        button(filter,"All operations",()=>render(true));
        render(false);
      });
      tab("Logs",()=>{
        add(content,"p","Recent service events. Application output and request contents are excluded.");
        add(content,"pre",data.logs.join("\n")||"No service events available.");
      });
      tab("Source",()=>{
        add(content,"p","Read-only copies selected by the server operator.");
        if (!data.sources.length) add(content,"p","No source snapshots are published.");
        for(const file of data.sources) button(row(content,file.name),"View",()=>load({action:"source",target:file.id}));
      });
    } catch(e) {
      if (epoch===id) note.textContent=(e.message||"Connection interrupted.")+" Refresh to check the current state before retrying.";
    } finally { if (epoch===id) refresh.disabled=false; }
  }
})();

(() => {
  const dialog = $("#course-start"), form = $("#course-setup");
  const links = $("#course-links"), error = $("#course-error");
  async function open(options) {
    error.textContent = "";
    form.inert = true;
    try {
      const response = await fetch("/open-course", {method:"POST", headers:{
        Authorization:"Bearer " + token, "Content-Type":"application/json"},
        body:JSON.stringify(options)});
      if (!response.ok) throw Error(await response.text() || "Check your session or update the runtime.");
      const result = await response.json();
      form.hidden = !result.setup;
      links.replaceChildren();
      for (const [name, url] of Object.entries(result.links || {})) {
        const label = {"sample-instructor":"Instructor","sample-ta":"TA","sample-student":"Student","other-student":"Second student"}[name];
        const link = add(links,"a",label + " ↗");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
    } catch (e) { error.textContent = e.message; }
    finally { form.inert = false; }
  }
  $("#course-open").onclick = hosted ? () => location.assign("/") : () => { dialog.showModal(); open({}); };
  form.onsubmit = event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    open({...data,initialize:true});
  };
  $("#course-close").onclick = () => dialog.close();
  dialog.onclose = () => form.reset();
})();
