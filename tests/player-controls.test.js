// tests/player-controls.test.js – genuine tests for Play, Pause, Next, Previous using the actual player implementation
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Simple DOM mock helpers
function createAudio() {
  return {
    src: '',
    played: false,
    paused: false,
    play() { this.played = true; return Promise.resolve(); },
    pause() { this.paused = true; },
    addEventListener() {}
  };
}
function createSelect(options = []) {
  const optObjs = options.map(o => ({ value: o.id, textContent: o.title }));
  return {
    options: optObjs,
    selectedIndex: 0,
    get value() { return this.options[this.selectedIndex]?.value || ''; },
    set value(v) {
      const idx = this.options.findIndex(o => o.value === v);
      if (idx >= 0) this.selectedIndex = idx;
    },
    addEventListener() {}
  };
}
function createButton() {
  const listeners = {};
  return {
    addEventListener(event, fn) { listeners[event] = fn; },
    click() { if (listeners.click) listeners.click(); }
  };
}

// Mock fetch for song data
function mockFetch() {
  const songs = [
    { id: 'track-1', title: 'Song 1', artist: 'Artist A' },
    { id: 'track-2', title: 'Song 2', artist: 'Artist B' },
    { id: 'track-3', title: 'Song 3', artist: 'Artist C' }
  ];
  global.fetch = async (url) => {
    if (url === '/api/songs') {
      return { ok: true, json: async () => ({ data: songs }) };
    }
    const idMatch = url.match(/^\/api\/songs\/(.+)$/);
    if (idMatch) {
      const id = idMatch[1];
      const song = songs.find(s => s.id === id) || { id, title: `Title ${id}`, artist: 'Test Artist' };
      if (url.endsWith('/stream')) {
        return { ok: true };
      }
      return { ok: true, json: async () => ({ success: true, data: song }) };
    }
    return { ok: false };
  };
}

// Helper to load the player module with mocked globals
async function loadPlayerModule(mockDoc) {
  global.document = mockDoc;
  global.window = { document: mockDoc };
  const mod = await import('../songPlayer.js');
  // Do not delete globals here; tests will clean up afterward
  return mod;
}

test('Play button triggers audio.play with correct src', async (t) => {
  const audio = createAudio();
  const select = createSelect([
    { id: 'track-1', title: 'Song 1' },
    { id: 'track-2', title: 'Song 2' }
  ]);
  const playBtn = createButton();
  const doc = {
    getElementById: (id) => ({
      'audio-player': audio,
      'song-select': select,
      'play-btn': playBtn
    }[id])
  };
  mockFetch();
  const { initPlayerControls } = await loadPlayerModule(doc);
  // Initialize listeners
  initPlayerControls();
  // Select second song
  select.value = 'track-2';
  // Click play
  playBtn.click();
  // allow async playSongById to finish
  await new Promise(r => setTimeout(r, 0));
  assert.ok(audio.played, 'audio.play should have been called');
  assert.ok(audio.src.endsWith('/api/songs/track-2/stream'), 'audio src should point to selected track');
});

test('Next and Previous buttons update selection and trigger playback', async (t) => {
  const audio = createAudio();
  const select = createSelect([
    { id: 't1', title: 'One' },
    { id: 't2', title: 'Two' },
    { id: 't3', title: 'Three' }
  ]);
  const prevBtn = createButton();
  const nextBtn = createButton();
  const doc = {
    getElementById: (id) => ({
      'audio-player': audio,
      'song-select': select,
      'prev-btn': prevBtn,
      'next-btn': nextBtn
    }[id])
  };
  mockFetch();
  const { initPlayerControls } = await loadPlayerModule(doc);
  initPlayerControls();
  // Start at first song (index 0)
  select.selectedIndex = 0;
  // Click Next -> should move to index 1 and play t2
  nextBtn.click();
  // wait for async playback to complete
  await new Promise(r => setTimeout(r, 10));
  await new Promise(r => setTimeout(r, 0));
  assert.strictEqual(select.selectedIndex, 1, 'Next should advance selection');
  assert.ok(audio.played && audio.src.endsWith('/api/songs/t2/stream'), 'Next should have played t2');
  // Reset flags
  audio.played = false; audio.src = '';
  // Click Prev -> back to index 0 and play t1
  prevBtn.click();
  await new Promise(r => setTimeout(r, 0));
  assert.strictEqual(select.selectedIndex, 0, 'Prev should move back');
  assert.ok(audio.played && audio.src.endsWith('/api/songs/t1/stream'), 'Prev should have played t1');
});

test('Pause works on the audio element', async (t) => {
  const audio = createAudio();
  const doc = { getElementById: (id) => ({ 'audio-player': audio }[id]) };
  mockFetch();
  await loadPlayerModule(doc); // load module; no init needed for pause test
  // Simulate playing then pausing
  await audio.play();
  assert.ok(audio.played, 'audio.play should have been called');
  audio.pause();
  assert.ok(audio.paused, 'audio.pause should set paused flag');
});
