# Webjects Bootstrap Image 1.0

This is the editable Python desktop for the [Webjects runtime](https://github.com/stefan-c-kremer/webjects). The [bootstrap directory](bootstrap) is a complete text image. It contains [the persistent object graph](bootstrap/image.json), [Python methods](bootstrap/methods) and the browser interface. SQLite working copies stay local.

## Try the original desktop

Follow the [runtime setup instructions](https://github.com/stefan-c-kremer/webjects#install-from-source). A recursive clone of Webjects includes the pinned Bootstrap Image. The first launch opens a private copy.

## Develop a descendant image

Clone this repository alongside the runtime as `webject-image` and create a branch. From the runtime folder, review the image code before importing it. The Workspace runs with your full Python permissions.

```sh
python3 -m webjects .working/dev --import-image ../webject-image/bootstrap --trust-image
python3 -m webjects .working/dev --open
```

Resume with just the second command. When ready to share, commit or preserve any separate edits to the text files first. The following export replaces the image directory on your branch.

```sh
python3 -m webjects .working/dev --export ../webject-image/bootstrap --update
git -C ../webject-image status --short
git -C ../webject-image diff
```

Review new files as well as tracked changes. The export resets the editor and transcript by default. Other data and code may contain private information. Commit only the reviewed text image. Test a fresh import after merging changes. Keep each developer's working database, launch URL and approval file private.

## License

Licensed under the [Apache License 2.0](LICENSE).
