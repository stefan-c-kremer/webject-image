def render(self, path):
    from webjects import children
    items = [child.render(path + "." + key)
             for key, child in children(self) if child.visible]
    return dict(kind="panel", path=path, label=self.text, children=items)
