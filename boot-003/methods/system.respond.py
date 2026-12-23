def respond(self, ctx):
  if isinstance(ctx.message, dict) and "website" in ctx.message:
    if ctx.user is None:
      raise PermissionError("Sign in as an owner to edit the site.")
    from webjects.publisher import edit_site
    return edit_site(ctx.db, ctx.message["website"])
  if isinstance(ctx.message, dict) and "checkMethod" in ctx.message:
    if ctx.user is None:
      raise PermissionError("Sign in as an owner to check methods.")
    source = ctx.message["checkMethod"]
    if type(source) is not str:
      raise ValueError("Expected Python source.")
    try:
      # Use the save validator without attaching, approving or calling the method.
      ctx.db.Method(source)
    except SyntaxError as error:
      import textwrap
      # Method() dedents the draft and strips leading blank lines before parsing.
      lines = source.split("\n")
      normalized = textwrap.dedent(source).strip().split("\n")
      first = next((i for i, line in enumerate(lines) if line.strip()), 0)
      index = min(len(normalized) - 1, max(0, (error.lineno or 1) - 1))
      line = min(len(lines) - 1, first + index)
      prefix = len(lines[line]) - len(lines[line].lstrip())
      prefix -= len(normalized[index]) - len(normalized[index].lstrip())
      column = min(len(lines[line]) + 1, max(1, (error.offset or 1) + prefix))
      return dict(ok=False, line=line + 1, column=column, message=error.msg)
    except (ValueError, TypeError, RecursionError, OverflowError) as error:
      line = next((i for i, text in enumerate(source.split("\n"), 1)
                   if text.strip() and not text.lstrip().startswith("#")), 1)
      return dict(ok=False, line=line, column=1, message=str(error))
    if not ctx.message.get("documentation"):
      return dict(ok=True)
    import ast
    import json
    import textwrap
    clean = textwrap.dedent(source).strip()
    fn = ast.parse(clean).body[0]
    doc = ast.get_docstring(fn)
    if "docEdit" not in ctx.message:
      return dict(ok=True, doc=doc)
    # Only rewrite the string expression. Keep comments and formatting elsewhere.
    requested = ctx.message["docEdit"]
    if requested is not None and type(requested) is not str:
      raise ValueError("Expected documentation text.")
    raw = source.split("\n")
    lines = clean.split("\n")
    first = next(i for i, line in enumerate(raw) if line.strip())
    stmt = fn.body[0]

    def position(number, byte):
      # Python's AST columns are UTF-8 byte offsets.
      row = first + number - 1
      line = lines[number-1]
      leading = len(raw[row]) - len(raw[row].lstrip()) - len(line) + len(line.lstrip())
      col = leading + len(line.encode()[:byte].decode())
      return sum(len(s)+1 for s in raw[:row]) + col

    start = position(stmt.lineno, stmt.col_offset)
    end = position(stmt.end_lineno, stmt.end_col_offset)
    inline = source[:start].split("\n")[-1].strip() != ""
    indent = "  " if inline else source[:start].split("\n")[-1]
    if requested is None:
      if doc is None:
        return dict(ok=True, source=source)
      if len(fn.body) == 1:
        replacement = "pass"
      elif fn.body[1].lineno == stmt.end_lineno:
        end = position(fn.body[1].lineno, fn.body[1].col_offset)
        replacement = ""
      else:
        replacement = ""
        if not source[end:].split("\n", 1)[0].strip():
          start -= len(indent)
          end = source.find("\n", end) + 1
    else:
      parts = [json.dumps(line, ensure_ascii=False)[1:-1] for line in requested.split("\n")]
      replacement = '"""' + ("\n" + indent).join(parts)
      if len(parts) > 1:
        replacement += "\n" + indent
      replacement += '"""'
      if doc is None:
        end = start
        replacement += "; " if inline else "\n" + indent
    result = source[:start] + replacement + source[end:]
    revised = ast.parse(ctx.db.Method(result).source).body[0]
    # Ensure a documentation edit cannot alter executable statements.
    if doc is not None:
      fn.body.pop(0)
      if not fn.body:
        fn.body.append(ast.Pass())
    if requested is not None:
      if ast.get_docstring(revised) is None:
        raise ValueError("Unable to create a docstring.")
      revised.body.pop(0)
    if ast.dump(fn) != ast.dump(revised):
      raise ValueError("Edit this docstring directly in the source pane.")
    return dict(ok=True, source=result)
  if isinstance(ctx.message, dict) and "highlightPython" in ctx.message:
    if ctx.user is None:
      raise PermissionError("Sign in as an owner to highlight source.")
    try:
      from webjects.highlight import highlight
    except ImportError:
      return None
    return highlight(ctx.message["highlightPython"])
  if isinstance(ctx.message, dict) and "inspect" in ctx.message:
    if "edit" in ctx.message or "operation" in ctx.message:
      if ctx.user is None:
        raise PermissionError("Sign in as an owner to edit.")
      return self.inspectObject(ctx.db, ctx.message["inspect"], ctx.message)
    return self.inspectObject(ctx.interaction._store, ctx.message["inspect"])
  if ctx.message is not None:
    self.dispatch(ctx)
  return self.render(ctx.db.desktop if ctx.editing else ctx.interaction)
