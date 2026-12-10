const LocalProvider = require('./localProvider');
const AudiusProvider = require('./audiusProvider');
const JamendoProvider = require('./jamendoProvider');
const CommercialProvider = require('./commercialProvider');

// Telugu Script to Latin Transliteration dictionary for popular terms & phonetics
const TELUGU_SCRIPT_MAP = [
  { script: /సామజవరగమన/gi, latin: 'Samajavaragamana' },
  { script: /ఇంకేం\s*ఇంకేం(\s*కావాలే)?/gi, latin: 'Inkem Inkem Inkem Kaavaale' },
  { script: /బుట్ట\s*బొమ్మ/gi, latin: 'Butta Bomma' },
  { script: /శ్రీవల్లి|శ్రీ\s*వల్లి/gi, latin: 'Srivalli' },
  { script: /సిద్\s*శ్రీరామ్/gi, latin: 'Sid Sriram' },
  { script: /అనిరుధ్/gi, latin: 'Anirudh' },
  { script: /దేవర/gi, latin: 'Devara' },
  { script: /పుష్ప/gi, latin: 'Pushpa' },
  { script: /ఆర్\s*ఆర్\s*ఆర్/gi, latin: 'RRR' },
  { script: /నాటు\s*నాటు/gi, latin: 'Naatu Naatu' },
  { script: /తెలుగు/gi, latin: 'Telugu' }
];

function transliterateTelugu(text) {
  if (!text) return '';
  let converted = text;
  for (const item of TELUGU_SCRIPT_MAP) {
    if (item.script.test(converted)) {
      converted = converted.replace(item.script, item.latin);
    }
  }
  return converted;
}

// Language classification helper for search results
function detectTrackLanguage(track) {
  const text = `${track.title || ''} ${track.artist || ''} ${track.album || ''} ${track.genre || ''}`.toLowerCase();
  
  if (
    text.includes('telugu') ||
    text.includes('tollywood') ||
    text.includes('samajavaragamana') ||
    text.includes('inkem') ||
    text.includes('butta bomma') ||
    text.includes('srivalli') ||
    text.includes('sid sriram') ||
    text.includes('thaman') ||
    text.includes('dsp') ||
    text.includes('devi sri prasad') ||
    text.includes('ram miriyala') ||
    text.includes('anurag kulkarni') ||
    text.includes('ala vaikunthapurramuloo') ||
    text.includes('geetha govindam') ||
    text.includes('devara') ||
    text.includes('pushpa')
  ) {
    return 'telugu';
  }

  if (
    text.includes('tamil') ||
    text.includes('kollywood') ||
    text.includes('anirudh') ||
    text.includes('ar rahman') ||
    text.includes('a.r. rahman') ||
    text.includes('yuvan') ||
    text.includes('harris jayaraj') ||
    text.includes('ilayaraja') ||
    text.includes('jailer') ||
    text.includes('leo') ||
    text.includes('vikram')
  ) {
    return 'tamil';
  }

  if (
    text.includes('hindi') ||
    text.includes('bollywood') ||
    text.includes('arijit') ||
    text.includes('shreya ghoshal') ||
    text.includes('neha kakkar') ||
    text.includes('pritam') ||
    text.includes('badshah') ||
    text.includes('atif aslam') ||
    text.includes('jubin nautiyal') ||
    text.includes('tum hi ho')
  ) {
    return 'hindi';
  }

  return 'english';
}

class MusicProviderManager {
  constructor() {
    this.providers = {
      local: new LocalProvider(),
      audius: new AudiusProvider({ appName: process.env.AUDIUS_APP_NAME || 'PREZIFY' }),
      jamendo: new JamendoProvider({ clientId: process.env.JAMENDO_CLIENT_ID || '' }),
      commercial: new CommercialProvider({
        providerType: process.env.COMMERCIAL_PROVIDER || 'none',
        apiKey: process.env.COMMERCIAL_API_KEY || ''
      })
    };
  }

  /**
   * Global Search across all registered providers with language detection & relevance ranking.
   * @param {string} query
   * @param {number} limit
   * @param {string} languageFilter - 'all' | 'telugu' | 'tamil' | 'hindi' | 'english'
   */
  async globalSearch(query, limit = 15, languageFilter = 'all') {
    const rawTerm = (query || '').trim();
    if (!rawTerm) {
      return { results: [], fullTrackCount: 0, warnings: [] };
    }

    // Transliterate Telugu script terms if present
    const term = transliterateTelugu(rawTerm);
    const filter = (languageFilter || 'all').toLowerCase();

    // Query active providers
    const activeProviders = Object.values(this.providers);
    const searchPromises = activeProviders.map(p =>
      p.search(term, limit).catch(err => ({
        results: [],
        warnings: [`[${p.name}] ${err.message}`]
      }))
    );

    const settled = await Promise.all(searchPromises);

    const mergedResults = [];
    const allWarnings = [];
    const seen = new Set();

    settled.forEach(outcome => {
      if (Array.isArray(outcome.warnings) && outcome.warnings.length > 0) {
        allWarnings.push(...outcome.warnings);
      }

      if (Array.isArray(outcome.results)) {
        outcome.results.forEach(track => {
          const dedupeKey = track.type === 'track'
            ? `track:${(track.title || '').toLowerCase()}:${(track.artist || '').toLowerCase()}`
            : `${track.type}:${track.id}`;

          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            
            // Assign detected language tag
            track.language = detectTrackLanguage(track);
            mergedResults.push(track);
          }
        });
      }
    });

    // Language Filtering: if a specific language is requested, filter strictly
    let filteredResults = mergedResults;
    if (filter && filter !== 'all') {
      filteredResults = mergedResults.filter(t => t.language === filter);
    } else {
      const qLower = term.toLowerCase();
      if (qLower.includes('telugu') || qLower.includes('samajavaragamana') || qLower.includes('inkem') || qLower.includes('butta bomma') || qLower.includes('srivalli')) {
        filteredResults = mergedResults.filter(t => t.language === 'telugu');
      } else if (qLower.includes('tamil')) {
        filteredResults = mergedResults.filter(t => t.language === 'tamil');
      } else if (qLower.includes('hindi') || qLower.includes('bollywood')) {
        filteredResults = mergedResults.filter(t => t.language === 'hindi');
      }
    }

    // Relevance Ranking: Exact matches at the top
    const qLower = term.toLowerCase();
    filteredResults.sort((a, b) => {
      const aTitle = (a.title || '').toLowerCase();
      const bTitle = (b.title || '').toLowerCase();
      const aArtist = (a.artist || '').toLowerCase();
      const bArtist = (b.artist || '').toLowerCase();

      const aExact = aTitle === qLower || aArtist === qLower;
      const bExact = bTitle === qLower || bArtist === qLower;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;

      const aStarts = aTitle.startsWith(qLower) || aArtist.startsWith(qLower);
      const bStarts = bTitle.startsWith(qLower) || bArtist.startsWith(qLower);
      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;

      // Playable full tracks ranked before non-playable metadata
      if (a.playbackAvailable && !b.playbackAvailable) return -1;
      if (!a.playbackAvailable && b.playbackAvailable) return 1;

      return 0;
    });

    const fullTrackCount = filteredResults.filter(t => t.type === 'track' && t.playbackAvailable && t.fullTrack).length;

    return {
      results: filteredResults,
      fullTrackCount,
      warnings: allWarnings
    };
  }
}

module.exports = new MusicProviderManager();
