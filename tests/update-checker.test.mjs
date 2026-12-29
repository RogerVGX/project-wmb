import assert from 'node:assert/strict';
import test from 'node:test';
import { checkForUpdates } from '../dist-electron/main/update-checker.js';

const tag = tag_name => async () => Response.json({ tag_name });

test('checks only the public latest endpoint and builds the link from the original tag', async () => {
  const result = await checkForUpdates('0.2.9', async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/RogerVGX/project-wmb/releases/latest');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(options.headers['User-Agent']);
    return Response.json({ tag_name: 'v0.2.10', html_url: 'https://example.org/' });
  });
  assert.deepEqual(result, {
    tag_name: 'v0.2.10',
    releaseUrl: 'https://github.com/RogerVGX/project-wmb/releases/tag/v0.2.10'
  });
});

test('SemVer ignores v and build metadata, respects prerelease precedence and rejects invalid tags', async () => {
  for (const version of ['v1.2.3', '1.2.3+build.7', '1.1.20', '1.2.3-rc.1', '2.0', 'v02.0.0', 'latest', '../other']) {
    assert.equal(await checkForUpdates('1.2.3', tag(version)), null, version);
  }
  assert.ok(await checkForUpdates('v1.2.3', tag('1.3.0')));
  assert.ok(await checkForUpdates('1.2.3-rc.2', tag('v1.2.3')));
  assert.equal(await checkForUpdates('invalid', tag('v1.2.3')), null);
});

test('offline, HTTP errors, malformed responses, drafts and prereleases are silent', async () => {
  for (const status of [403, 404, 429, 500]) {
    assert.equal(await checkForUpdates('1.0.0', async () => Response.json({ tag_name:'v2.0.0' }, {status})), null);
  }
  for (const data of [null, {}, {tag_name:2}, {tag_name:'v2.0.0', draft:true}, {tag_name:'v2.0.0', prerelease:true}]) {
    assert.equal(await checkForUpdates('1.0.0', async () => Response.json(data)), null);
  }
  assert.equal(await checkForUpdates('1.0.0', async () => new Response('<html>')), null);
  assert.equal(await checkForUpdates('1.0.0', async () => { throw new TypeError('offline'); }), null);
});

test('the timeout aborts stalled requests including a pending body read', {timeout:2000}, async () => {
  for (const duringBody of [false, true]) {
    let aborted = false;
    const update = await checkForUpdates('1.0.0', async (_, {signal}) => {
      const stalled = () => new Promise((_, reject) => signal.addEventListener('abort', () => {
        aborted = true;
        reject(signal.reason);
      }, {once:true}));
      return duringBody ? {ok:true, json:stalled} : stalled();
    }, 15);
    assert.equal(aborted, true);
    assert.equal(update, null);
  }
});
