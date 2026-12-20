def respond(self, ctx):
    if ctx.message is not None:
        self.dispatch(ctx)
    return self.render(ctx.db.desktop if ctx.editing else ctx.interaction)
