def render(self, root):
    import json
    nodes = self.tree(root)
    view = root.render("desktop")
    remaining = set(nodes)

    def check(item):
        path = item["path"]
        remaining.remove(path)
        if not isinstance(item["label"], str):
            raise TypeError("Expected a string label")
        kind = item["kind"]
        if kind == "panel":
            for child in item["children"]:
                check(child)
        elif kind == "text":
            if not isinstance(item["value"], str) or type(item["readonly"]) is not bool:
                raise TypeError("Invalid text control")
        elif kind != "button":
            raise ValueError("Unknown display primitive")

    check(view)
    if remaining:
        raise ValueError("Missing controls in view")
    json.dumps(view, allow_nan=False)
    return view
