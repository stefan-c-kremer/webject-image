def dispatch(self, ctx):
    from types import SimpleNamespace
    nodes = self.tree(ctx.interaction)
    sender = nodes[ctx.message["sender"]]
    c = ctx.interaction._store.classes
    if not isinstance(sender, c.Button):
        raise ValueError("Only a displayed button can receive clicks")
    for path, value in ctx.message["inputs"].items():
        field = nodes[path]
        if not isinstance(field, c.TextArea) or field.readonly or type(value) is not str:
            raise ValueError("Invalid input")
        field.input(value)
    ctx.event = SimpleNamespace(sender=sender, target=sender, type="click")
    sender.onclick()
