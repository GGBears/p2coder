# Releasing on GitHub

The plugin is distributed as a repository directory, not as an npm package.
This checklist covers the first public release.

Пошаговая версия на русском: [PUBLISHING.ru.md](PUBLISHING.ru.md).

## Before the first push

1. Review `LICENSE` and replace “p2coder contributors” with the preferred
   copyright holder if needed.
2. Run the tests:

   ```sh
   npm test
   ```

3. Create an empty repository on GitHub, for example `p2coder`, without an
   initial README or license.
4. From this directory add the remote and publish `main`:

   ```sh
   git remote add origin https://github.com/<OWNER>/p2coder.git
   git push -u origin main
   ```

5. Optionally add repository metadata to `package.json` and commit it:

   ```json
   "homepage": "https://github.com/<OWNER>/p2coder#readme",
   "bugs": { "url": "https://github.com/<OWNER>/p2coder/issues" },
   "repository": {
     "type": "git",
     "url": "https://github.com/<OWNER>/p2coder.git"
   }
   ```

   Replace every `<OWNER>` with the GitHub account or organization that owns
   the repository. Do not leave angle-bracket placeholders in a release.

## Tag and GitHub release

```sh
git tag -a v1.0.0 -m "p2coder 1.0.0"
git push origin v1.0.0
```

Create a GitHub Release from the tag and use the matching `CHANGELOG.md`
section as release notes. The CI workflow must be green on the commit you tag.

The plugin itself is installed from a cloned directory through
**Plugins → Add plugin**; no marketplace or npm publication step is required.
