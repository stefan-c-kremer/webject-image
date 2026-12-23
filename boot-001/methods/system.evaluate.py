def evaluate(self, ctx, mode):
    import io
    import textwrap
    from contextlib import redirect_stdout, redirect_stderr
    from webjects import children
    ctx.editing = True
    db = ctx.db
    work = db.desktop.workspace
    source = work.editor.value = ctx.interaction.workspace.editor.value
    selected = ctx.message.get("selection", "")
    if selected and selected not in source:
        raise ValueError("Selection is outside the editor")
    code = textwrap.dedent(selected or source).strip()
    if mode not in ("exec", "eval") or not code:
        raise ValueError("Select or enter Python to run")
    namespace = dict(db=db, classes=db.classes, desktop=db.desktop,
                     application=db.application, interaction=ctx.interaction,
                     event=ctx.event, self=work, children=children, Method=db.Method,
                     Class=db.Class, **dict(db.classes))
    output = io.StringIO()
    with redirect_stdout(output), redirect_stderr(output):
        compiled = compile(code, "<Workspace>", mode)
        if mode == "exec":
            exec(compiled, namespace)
        else:
            result = eval(compiled, namespace)
            print(result if isinstance(result, str) else repr(result))
    work.output.value = output.getvalue().rstrip("\n") or "Done."
