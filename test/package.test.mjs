import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8')
const exists = relative => fs.existsSync(path.join(root, relative))
const manifest = JSON.parse(read('package.json'))

assert.equal(manifest.name, 'p2coder')
assert.equal(manifest.type, 'module')
assert.equal(manifest.license, 'MIT')
assert.equal(manifest.engines.node, '>=20')
assert.equal(manifest.engines.dsh, '^0.3.0-rc.3')
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(manifest.dsh.client.platform, 'web')
assert.equal(manifest.dsh.client.immediately, true)
assert.equal(manifest.exports['.'], './index.js')
assert.equal(manifest.exports['./client'], './client.js')
assert.equal(manifest.exports['./icon'], './icon.svg')
assert.match(manifest.scripts.test, /test\/p2coder\.test\.mjs/)
assert.match(manifest.scripts.test, /test\/package\.test\.mjs/)

const patch = read('cordis.patch.yml')
assert.match(patch, /id: p2coder/)
assert.match(patch, /name: p2coder/)

const locales = ['en', 'ru', 'zh'].map(id => {
  const locale = JSON.parse(read(`locale/${id}.json`))
  assert.equal(typeof locale.meta.title, 'string')
  assert.equal(typeof locale.meta.description, 'string')
  assert.ok(locale.meta.description.length > 200)
  assert.equal(locale.meta.detail, undefined)
  return locale
})
assert.equal(locales[0].meta.title, locales[1].meta.title)
assert.equal(locales[1].meta.title, locales[2].meta.title)

const icon = read('icon.svg')
assert.ok(fs.statSync(path.join(root, 'icon.svg')).size < 256 * 1024)
assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36">/)
assert.doesNotMatch(icon, /<script|<text|<style|onload=|<image|<foreignObject/i)
assert.equal((icon.match(/<svg\b/g) ?? []).length, 1)
assert.equal((icon.match(/<\/svg>/g) ?? []).length, 1)

const client = read('client.js')
new vm.Script(client, { filename: 'client.js' })
assert.match(client, /window\.__ModuleLoader__\.load\(/)
assert.match(client, /id: 'p2coder'/)
assert.doesNotMatch(client, /@deepseek-ai\/dsh-client-ui-primitives/)
assert.doesNotMatch(client, /document\.body|createPortal|appendChild/)
assert.doesNotMatch(client, /^\s*import\s/m, 'the browser module is loaded by the DSH module table')

const screenshot = 'docs/screenshots/controls-paused.webp'
assert.equal(exists(screenshot), true)
assert.ok(fs.statSync(path.join(root, screenshot)).size > 1000)
assert.match(read('README.md'), /docs\/screenshots\/controls-paused\.webp/)
assert.match(read('README.ru.md'), /docs\/screenshots\/controls-paused\.webp/)
assert.match(read('README.md'), /\[Русский\]\(README\.ru\.md\)/)
assert.match(read('README.ru.md'), /\[English\]\(README\.md\)/)

for (const file of [
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'README.md',
  'README.ru.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'RELEASING.md',
  'PUBLISHING.ru.md',
  'LICENSE',
  '.gitignore',
  '.gitattributes',
  '.editorconfig',
  '.github/workflows/ci.yml',
  '.github/dependabot.yml',
  '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml',
  '.github/ISSUE_TEMPLATE/config.yml',
  '.github/pull_request_template.md',
  'test/p2coder.test.mjs',
  'test/package.test.mjs',
]) {
  assert.equal(exists(file), true, `missing repository file: ${file}`)
}

assert.match(read('LICENSE'), /^MIT License/)
assert.match(read('CHANGELOG.md'), /## \[1\.0\.0\] - 2026-12-24/)
assert.match(read('.github/workflows/ci.yml'), /run: npm test/)
assert.match(read('.gitignore'), /^\.dsh\/$/m)
assert.doesNotMatch(read('package.json'), /OWNER/)

console.log('p2coder package validation: PASS')
