# Webjects starter images

Use the [Image Library](https://github.com/stefan-c-kremer/webjects) to start from a bundled image. The original **boot-000** lives in [bootstrap](bootstrap). The general starters progress through [boot-006](boot-006), and the course applications through [academic-006](academic-006). See the [catalogue](https://github.com/stefan-c-kremer/webjects/blob/main/catalogue.json) for each image’s parent and features.

The runtime pins a reviewed image commit. The separate [starter-backups](https://github.com/stefan-c-kremer/webject-image/tree/starter-backups) branch holds development snapshots that may be ahead of that release. See [backup coverage and recovery](https://github.com/stefan-c-kremer/webjects/blob/main/STARTER-BACKUPS.md).

## Original bootstrap

This is the editable Python desktop for the [Webjects runtime](https://github.com/stefan-c-kremer/webjects). The [bootstrap directory](bootstrap) is a complete text image. It contains [the persistent object graph](bootstrap/image.json), [Python methods](bootstrap/methods) and the browser interface. SQLite working copies stay local.

## Try the original desktop

Follow the [runtime setup instructions](https://github.com/stefan-c-kremer/webjects#install-from-source). A recursive clone of Webjects includes the pinned Bootstrap Image. The first launch opens a private copy.

## Develop a descendant image

Keep classless objects available alongside class instances. The bootstrap image uses classless `application` and `system` objects. Attach persistent fields and methods directly to either object. For a new singleton, create it once with `db.Object()`, store it under a stable name and reference that object wherever needed. Preserve its identity and direct methods when publishing a descendant image.

Design images so objects can precede classes. A future refactoring may extract shared methods into a class while retaining the original object's identity and unique state. Keep references independent of class names. An upgrade must preserve object IDs, aliases, ownership and access grants, avoid rerunning constructors, and flag changes in method binding for review.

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
