import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PLUGIN_ID } from '../../src/core/ids.ts'

test('the plugin id matches plugin.yaml, the dashboard manifest and package.json', () => {
  const yaml = readFileSync('plugin.yaml', 'utf8')
  assert.match(yaml, new RegExp(`^name: ${PLUGIN_ID}$`, 'm'))
  const manifest = JSON.parse(readFileSync('dashboard/manifest.json', 'utf8'))
  assert.equal(manifest.name, PLUGIN_ID)
  assert.equal(manifest.api, 'plugin_api.py')
  assert.equal(manifest.tab.hidden, true)
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(pkg.name, PLUGIN_ID)
})

test('versions agree across plugin.yaml, manifest.json and package.json', () => {
  const yamlVersion = /^version: (.+)$/m.exec(readFileSync('plugin.yaml', 'utf8'))?.[1]
  const manifest = JSON.parse(readFileSync('dashboard/manifest.json', 'utf8'))
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(manifest.version, yamlVersion)
  assert.equal(pkg.version, yamlVersion)
})
