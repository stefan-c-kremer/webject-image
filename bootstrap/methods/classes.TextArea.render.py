def render(self, path):
    return dict(kind="text", path=path, label=self.text,
                value=self.value, readonly=self.readonly)
