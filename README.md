# Widget builds

This builds and signs widgets for [Driftglass](https://github.com/driftglass-tb/driftglass), so that others can use
them. [Making widgets](https://github.com/driftglass-tb/driftglass/blob/main/docs/widgets.md) is about how to make one.

**To get one built,** use **Publish** in the Widget toolkit, or
[open an issue](https://github.com/driftglass-tb/widget-builds/issues/new?template=build.yml). A few minutes later there's
an answer, with a link to the package or with what's wrong. Nobody has to approve it.

- It has to be a public repository of yours, and the commit has to be on its default branch.
- For a repository of a team, add a `driftglass.json` with who can publish from it, by the number of their account:
  `{"publishers": {"you": 12345}}`. The answer to an issue says what yours is.
- The `id` of a widget belongs to the repository that used it first. Every version can be built once.

**The signature means** that this built the widget from that source, with the compiler of Driftglass, and that it says
everything that it needs. **It doesn't mean that anyone looked at it.** People get a warning about that, until the widget
is in [the catalog](https://github.com/driftglass-tb/driftglass/tree/main/extensions).

## How it works

[The workflow](.github/workflows/build.yml) has separate jobs, so that nothing of a stranger gets near the key:

1. **check** reads the issue, and checks that the repository belongs to whoever opened it.
2. **compile** has the files of the widget, and no key or token. It reads them, and never runs them.
3. **sign** has the key. It takes the result of the job before it, says itself who it's from, and signs that. Then it makes
   a [release](https://github.com/driftglass-tb/widget-builds/releases), and writes it down in [`published.json`](published.json).
4. **answer** answers the issue and closes it.

Anyone can check a build: compile the same commit with the same compiler, and compare the checksum of `widget.js`.

The compiler comes from the commit of Driftglass in the workflow. To use a newer one, change it there.
To test the scripts: `node --test scripts/scripts.test.mjs`.
