def __init__(self, text="", **properties):
    self.text = text
    for key, value in properties.items():
        setattr(self, key, value)
