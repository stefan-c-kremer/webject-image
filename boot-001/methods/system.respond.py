def respond(self, ctx):
    if isinstance(ctx.message, dict) and "inspect" in ctx.message:
        return self.inspectObject(ctx.interaction._store, ctx.message["inspect"])
    if ctx.message is not None:
        self.dispatch(ctx)
    return self.render(ctx.db.desktop if ctx.editing else ctx.interaction)
