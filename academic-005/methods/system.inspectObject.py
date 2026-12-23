def inspectObject(self, root, path, change=None):
  """Follow stored fields only. Inspect one level so aliases and cycles stay finite."""
  from pyrsisto import _Dict, _List, _Tuple, _Node
  from pyrsisto.classes import Member, PersistentClass
  from pyrsisto.methods import BoundMethod
  from pyrsisto.ownership import base_slot, CLASS_SLOT
  if type(path) is not list or len(path) > 48 or any(type(k) not in (str, int) for k in path):
    raise ValueError("Choose a path up to 48 fields deep.")

  def fields(value):
    if isinstance(value, (_List, _Tuple)):
      for index in range(len(value)):
        yield index, value, ""
      return
    records = []
    if isinstance(value, Member):
      records.append((_Dict(root, value._id), ""))
    elif isinstance(value, _Dict):
      records.append((value, ""))
    if isinstance(value, (Member, PersistentClass)):
      cls = type(value) if isinstance(value, Member) else value
      for base in cls.__mro__:
        if isinstance(base, PersistentClass):
          records.append((base._record, "" if base is value else base.__name__))
    seen = set()
    for record, origin in records:
      for key in record:
        if type(key) not in (str, int) or key in seen or key == "__pyrsisto_name__":
          continue
        if origin and base_slot(key):
          continue
        seen.add(key)
        yield key, record, origin

  def describe(value):
    if isinstance(value, BoundMethod):
      return "Method", value.source, None
    if isinstance(value, PersistentClass):
      return "Class", value.__name__, value._record._id
    if isinstance(value, _Node):
      label = type(value).__name__.lstrip("_")
      return label, "", value._id
    return type(value).__name__, value if type(value) is str else repr(value), None

  target = root
  origin = ""
  for part in path:
    for key, record, origin in fields(target):
      if key == part and type(key) == type(part):
        target = record[key]
        break
    else:
      raise ValueError("This field is no longer available. Return to its parent.")
  kind, text, identity = describe(target)
  import hashlib
  import json
  import keyword
  import math

  def location(node):
    # Always check the ownership path, even when browsing through an alias.
    seen, parts = set(), []
    while node != root._id:
      if node in seen:
        return None
      seen.add(node)
      owner = root._db.execute("SELECT parent,slot FROM refs WHERE child=? AND owning=1",
                               (node,)).fetchone()
      if not owner:
        return None
      node, slot = owner
      parts.append(slot)
    if parts and parts[-1] in ("security", "browser"):
      return None
    return tuple(reversed(parts))

  def revision(node, name, value):
    label, source, _ = describe(value)
    data = json.dumps([node, name, label, source]).encode()
    return hashlib.sha256(data).hexdigest()

  def parse(label, value):
    if type(value) is not str:
      raise ValueError("Expected text from the editor.")
    if label == "Method":
      if change.get("approve") is not True:
        raise PermissionError("Review and trust the method before saving.")
      return root.Method(value)
    if label == "bool":
      if value not in ("True", "False"):
        raise ValueError("Choose True or False.")
      return value == "True"
    if label == "int":
      return int(value)
    if label == "float":
      number = float(value)
      if not math.isfinite(number):
        raise ValueError("Enter a finite number.")
      return number
    if label == "str":
      return value
    raise ValueError("Choose a supported field type.")

  def scalar(value):
    return isinstance(value, BoundMethod) or type(value) in (bool, int, float, str)

  edit = None
  if (path and not isinstance(record, _Tuple) and scalar(target)
          and location(record._id) is not None
          and not (record._id == root._id and key in ("format_version", "webjectsLineage"))):
    edit = dict(revision=revision(record._id, key, target), origin=origin)

  where = location(identity) if isinstance(target, (_Dict, PersistentClass, Member)) else None
  writable = where is not None and len(path) < 48
  # Keep the launcher, Workspace controls and rendering methods usable.
  required = {
    ("application", "cookieDisclosure"): ("summary", "heading", "message"),
    ("application", "welcomePage"): ("heading", "message"),
    (): ("format_version", "webjectsLineage"),
    ("system",): ("starter", "tree", "render", "dispatch", "evaluate", "respond", "inspectObject"),
    ("classes", "Webject"): ("visible", "text", "__init__", "hide", "show"),
    ("classes", "Container"): ("render",),
    ("classes", "Button"): ("render",),
    ("classes", "TextArea"): ("readonly", "value", "render", "input"),
    ("desktop",): ("text",),
    ("desktop", "workspace"): ("text",),
    ("desktop", "workspace", "execute"): ("text", "onclick"),
    ("desktop", "workspace", "evaluate"): ("text", "onclick"),
    ("desktop", "workspace", "editor"): ("text", "value"),
    ("desktop", "workspace", "output"): ("text", "readonly", "value"),
  }

  def removable(name, value, inherited):
    return (writable and not inherited and type(name) is str and not name.startswith("_")
            and name not in required.get(where, ()) and scalar(value))

  if change is not None:
    action = change.get("operation", "edit")
    if action == "edit":
      if not edit:
        raise PermissionError("This field is read-only.")
      if change.get("revision") != edit["revision"]:
        raise ValueError("This field changed. Copy your draft and refresh before editing again.")
      record[key] = parse(kind, change["edit"])
    elif action in ("create", "delete"):
      if not writable or change.get("parent") != identity:
        raise PermissionError("This object changed or is read-only. Refresh the Inspector.")
      name = change.get("name")
      if type(name) is not str:
        raise ValueError("Enter a name.")
      if action == "create":
        if (not name.isidentifier() or name.startswith("_") or keyword.iskeyword(name)
                or len(name.encode()) > 96 or (where == () and name in required[()])
                or (not isinstance(target, Member) and hasattr(type(target), name))):
          raise ValueError("Use a public Python identifier that is not reserved.")
        if any(type(k) is str and k.casefold() == name.casefold() for k, _, _ in fields(target)):
          raise ValueError("That name is already defined or inherited.")
        value = parse(change.get("kind"), change.get("value"))
        if isinstance(target, (Member, PersistentClass)):
          setattr(target, name, value)
        else:
          target[name] = value
      else:
        for k, owner, inherited in fields(target):
          if k == name:
            value = owner[k]
            if not removable(k, value, inherited):
              raise PermissionError("Only local, nonessential fields and methods can be deleted.")
            if change.get("revision") != revision(identity, k, value):
              raise ValueError("This item changed. Refresh before deleting it.")
            del owner[k]
            break
        else:
          raise ValueError("This item no longer exists. Refresh the Inspector.")
    else:
      raise ValueError("Unknown Inspector operation.")
    root.check_integrity()
    return dict(saved=True)

  import ast
  rows = []
  for key, record, origin in fields(target):
    child = record[key]
    child_kind, preview, child_id = describe(child)
    summary = ""
    if isinstance(child, BoundMethod):
      documentation = ast.get_docstring(ast.parse(child.source).body[0])
      if documentation:
        summary = documentation.splitlines()[0][:160]
    label = "Class" if key == CLASS_SLOT else ("Base class" if base_slot(key) else str(key))
    token = revision(identity, key, child) if removable(key, child, origin) else None
    rows.append(dict(key=key, label=label, origin=origin, kind=child_kind,
                     preview=preview[:120], summary=summary, identity=child_id, deletion=token))
  return dict(kind=kind, text=text, identity=identity, rows=rows, edit=edit, writable=writable)
