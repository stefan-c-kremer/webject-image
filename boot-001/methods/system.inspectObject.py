def inspectObject(self, root, path):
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
    for part in path:
        for key, record, _ in fields(target):
            if key == part and type(key) == type(part):
                target = record[key]
                break
        else:
            raise ValueError("This field is no longer available. Return to its parent.")
    kind, text, identity = describe(target)
    rows = []
    for key, record, origin in fields(target):
        child_kind, preview, child_id = describe(record[key])
        label = "Class" if key == CLASS_SLOT else ("Base class" if base_slot(key) else str(key))
        rows.append(dict(key=key, label=label, origin=origin, kind=child_kind,
                         preview=preview[:120], identity=child_id))
    return dict(kind=kind, text=text, identity=identity, rows=rows)
