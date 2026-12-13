/* Local MP3 export. lamejs 1.2.1 (LGPL), https://github.com/zhuker/lamejs
 * LAME: https://lame.sourceforge.net/ — distributed unmodified in vendor/. */
const RecordingExport = (() => {
  function filename(question) {
    const q = question || {};
    const raw = String(q.part === 2 ? (q.topic || q.title || '') : (q.title || ''));
    let name = raw.normalize('NFC')
      .replace(/[\p{P}\p{S}\p{Cc}\p{Cf}]/gu, '')
      .replace(/\s+/g, ' ').trim();
    // Leave room for the extension and avoid splitting a Unicode surrogate pair.
    name = Array.from(name).slice(0, 120).join('').trim();
    if (!name) name = 'Part ' + (q.part || 1) + ' 录音';
    if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name)) name = '_' + name;
    return name + '.mp3';
  }
  async function toMp3(blob, isCurrent = () => true) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || typeof lamejs === 'undefined') throw new Error('当前浏览器无法转换 MP3，请使用最新版 Chrome / Edge');
    const context = new AudioCtx();
    try {
      const audio = await context.decodeAudioData(await blob.arrayBuffer());
      const encoder = new lamejs.Mp3Encoder(1, audio.sampleRate, 128);
      const source = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
      const pcm = new Int16Array(1152), parts = [];
      for (let offset = 0, frame = 0; offset < audio.length; offset += 1152, frame++) {
        if (!isCurrent()) throw new DOMException('录音已切换', 'AbortError');
        const length = Math.min(1152, audio.length - offset);
        for (let i = 0; i < length; i++) {
          let sample = 0;
          for (const channel of source) sample += channel[offset + i] / source.length;
          sample = Math.max(-1, Math.min(1, sample));
          pcm[i] = Math.round(sample * (sample < 0 ? 32768 : 32767));
        }
        const data = encoder.encodeBuffer(pcm.subarray(0, length));
        if (data.length) parts.push(new Uint8Array(data));
        if (frame % 32 === 31) await new Promise(resolve => setTimeout(resolve, 0));
      }
      const tail = encoder.flush();
      if (tail.length) parts.push(new Uint8Array(tail));
      return new Blob(parts, { type: 'audio/mpeg' });
    } finally { await context.close(); }
  }
  return { filename, toMp3 };
})();
