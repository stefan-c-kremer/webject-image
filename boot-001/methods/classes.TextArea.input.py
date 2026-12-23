def input(self, value):
    if not self.readonly:
        self.value = value
