def tree(self, root):
    """Index the visible Webjects and reject cycles or ambiguous event paths."""
    from webjects import children
    nodes = {}
    seen = set()

    def visit(node, path):
        if node._id in seen:
            raise ValueError("A visual Webject must have one location")
        seen.add(node._id)
        nodes[path] = node
        if isinstance(node, root._store.classes.Container):
            for name, child in children(node):
                if child.visible:
                    visit(child, path + "." + name)

    visit(root, "desktop")
    return nodes
