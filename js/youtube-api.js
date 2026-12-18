// 로그인 없이 동작하는 YouTube 유틸리티, 재생목록 추출, 검색 및 저장소 모듈
window.YouTubeAPI = (() => {
  const PIPED_INSTANCES = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.tokhmi.xyz',
    'https://api.piped.private.coffee',
    'https://pipedapi.in.projectsegfau.lt',
  ];

  const INVIDIOUS_INSTANCES = [
    'https://inv.nadeko.net',
    'https://invidious.nerdvpn.de',
    'https://yewtu.be',
  ];

  let extractorPlayer = null;
  let extractorReady = false;

  // URL에서 videoId 또는 playlistId 추출
  function parseYouTubeUrl(input) {
    const raw = (input || '').trim();
    if (!raw) return null;

    if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
      return { type: 'video', videoId: raw };
    }

    try {
      const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      const listId = url.searchParams.get('list');
      let videoId = url.searchParams.get('v');

      if (!videoId && url.hostname.includes('youtu.be')) {
        videoId = url.pathname.slice(1).split('/')[0];
      }
      if (!videoId && url.pathname.includes('/shorts/')) {
        videoId = url.pathname.split('/shorts/')[1]?.split('/')[0];
      }
      if (!videoId && url.pathname.includes('/live/')) {
        videoId = url.pathname.split('/live/')[1]?.split('/')[0];
      }
      if (!videoId && url.pathname.includes('/embed/')) {
        videoId = url.pathname.split('/embed/')[1]?.split('/')[0];
      }

      // list= 파라미터가 있고 playlist 페이지이거나 재생목록 의도일 때
      if (listId && (!videoId || url.pathname.includes('/playlist'))) {
        return { type: 'playlist', listId };
      }
      if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        const isLive = url.pathname.includes('/live/');
        return { type: 'video', videoId, listId: listId || null, isLive };
      }
      if (listId) {
        return { type: 'playlist', listId };
      }
    } catch {
      return null;
    }
    return null;
  }

  // 공식 YouTube oEmbed로 영상 제목/썸네일 조회 (CORS 허용, 로그인 불필요)
  async function fetchVideoMetadata(videoId) {
    const fallback = {
      videoId,
      title: `YouTube 영상 (${videoId})`,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      channelTitle: '',
    };

    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const res = await fetch(oembedUrl);
      if (!res.ok) return fallback;
      const data = await res.json();
      return {
        videoId,
        title: data.title || fallback.title,
        thumbnail: data.thumbnail_url || fallback.thumbnail,
        channelTitle: data.author_name || '',
      };
    } catch {
      return fallback;
    }
  }

  // 숨김 YT.Player를 이용해 API 키 없이 공개/일부공개 유튜브 재생목록 곡 목록 추출
  function extractPlaylistIds(listId) {
    return new Promise((resolve, reject) => {
      if (!window.YT || !window.YT.Player) {
        reject(new Error('YouTube 플레이어가 아직 준비되지 않았습니다. 잠시 후 다시 시도해주세요.'));
        return;
      }

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('재생목록을 불러오는 데 시간이 초과되었습니다. 비공개 재생목록이 아닌지 확인해주세요.'));
        }
      }, 12000);

      function runCue() {
        extractorPlayer.cuePlaylist({ list: listId, listType: 'playlist' });
      }

      if (extractorPlayer && extractorReady) {
        // 기존 인스턴스 재사용 시 이벤트 핸들러 갱신
        currentExtractorResolve = (ids) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(ids);
          }
        };
        currentExtractorReject = (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(err);
          }
        };
        runCue();
        return;
      }

      currentExtractorResolve = (ids) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          resolve(ids);
        }
      };
      currentExtractorReject = (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      };

      const originParam =
        window.location.origin && window.location.origin.startsWith('http')
          ? window.location.origin
          : undefined;

      extractorPlayer = new window.YT.Player('ytPlaylistExtractor', {
        width: '1',
        height: '1',
        playerVars: originParam ? { origin: originParam } : {},
        events: {
          onReady: (e) => {
            extractorReady = true;
            const iframe = e.target?.getIframe?.();
            if (iframe) {
              iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            }
            runCue();
          },
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.CUED) {
              const ids = extractorPlayer.getPlaylist() || [];
              if (ids.length > 0) {
                currentExtractorResolve?.(ids);
              } else {
                currentExtractorReject?.(new Error('재생목록이 비어 있거나 가져올 수 없습니다.'));
              }
            }
          },
          onError: () => {
            currentExtractorReject?.(new Error('유효하지 않거나 비공개로 설정된 재생목록입니다.'));
          },
        },
      });
    });
  }

  let currentExtractorResolve = null;
  let currentExtractorReject = null;

  async function fetchPlaylistTracks(listId) {
    const ids = await extractPlaylistIds(listId);
    const limited = ids.slice(0, 50); // 빠른 로딩을 위해 최대 50곡
    const tracks = [];
    const batchSize = 8;

    for (let i = 0; i < limited.length; i += batchSize) {
      const chunk = limited.slice(i, i + batchSize);
      const metas = await Promise.all(chunk.map((id) => fetchVideoMetadata(id)));
      tracks.push(...metas);
    }
    return tracks;
  }

  async function fetchWithTimeout(url, ms = 4500) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), ms);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(id);
    }
  }

  // 로그인 없는 유튜브 검색 (Piped / Invidious 공개 API 다중 폴백)
  async function searchVideos(query) {
    for (const base of PIPED_INSTANCES) {
      try {
        const data = await fetchWithTimeout(
          `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
          4000
        );
        const items = (data.items || [])
          .filter((it) => it.url && it.url.includes('v='))
          .slice(0, 10)
          .map((it) => {
            const videoId = it.url.split('v=')[1]?.split('&')[0];
            return {
              videoId,
              title: it.title || '제목 없음',
              channelTitle: it.uploaderName || '',
              thumbnail: it.thumbnail || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            };
          });
        if (items.length > 0) return items;
      } catch {
        // 다음 인스턴스 시도
      }
    }

    for (const base of INVIDIOUS_INSTANCES) {
      try {
        const data = await fetchWithTimeout(
          `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
          4000
        );
        const items = (Array.isArray(data) ? data : [])
          .filter((it) => it.videoId)
          .slice(0, 10)
          .map((it) => ({
            videoId: it.videoId,
            title: it.title || '제목 없음',
            channelTitle: it.author || '',
            thumbnail: `https://i.ytimg.com/vi/${it.videoId}/mqdefault.jpg`,
          }));
        if (items.length > 0) return items;
      } catch {
        // 다음 인스턴스 시도
      }
    }

    throw new Error('SEARCH_UNAVAILABLE');
  }

  return {
    parseYouTubeUrl,
    fetchVideoMetadata,
    fetchPlaylistTracks,
    searchVideos,
  };
})();

// 저장된 플레이리스트 관리 (로컬 저장소 + 선택적 Firebase 클라우드 서버 동기화)
window.SavedPlaylistsStore = (() => {
  const STORAGE_KEY = 'yt_party_saved_playlists';
  const DB_URL_KEY = 'yt_party_firebase_url';

  function getFirebaseUrl() {
    const saved = localStorage.getItem(DB_URL_KEY) || '';
    const fallback = window.APP_CONFIG?.FIREBASE_DB_URL || '';
    return (saved || fallback).trim().replace(/\/+$/, '');
  }

  function setFirebaseUrl(url) {
    localStorage.setItem(DB_URL_KEY, (url || '').trim().replace(/\/+$/, ''));
  }

  function getLocalAll() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function setLocalAll(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  async function listAll() {
    const fbUrl = getFirebaseUrl();
    if (fbUrl) {
      try {
        const res = await fetch(`${fbUrl}/playlists.json`);
        if (res.ok) {
          const data = await res.json();
          const arr = data ? Object.values(data) : [];
          arr.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
          setLocalAll(arr);
          return arr;
        }
      } catch (e) {
        console.warn('Firebase 조회 실패, 로컬 목록 사용:', e);
      }
    }
    return getLocalAll();
  }

  async function savePlaylist(playlist) {
    const id = playlist.savedId || 'saved-' + Date.now().toString(36);
    const entry = {
      savedId: id,
      name: playlist.name,
      tracks: playlist.tracks || [],
      savedAt: Date.now(),
    };

    const current = getLocalAll().filter((p) => p.savedId !== id && p.name !== entry.name);
    current.unshift(entry);
    setLocalAll(current);

    const fbUrl = getFirebaseUrl();
    if (fbUrl) {
      await fetch(`${fbUrl}/playlists/${encodeURIComponent(id)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
    }

    return entry;
  }

  async function removePlaylist(savedId) {
    const current = getLocalAll().filter((p) => p.savedId !== savedId);
    setLocalAll(current);

    const fbUrl = getFirebaseUrl();
    if (fbUrl) {
      await fetch(`${fbUrl}/playlists/${encodeURIComponent(savedId)}.json`, {
        method: 'DELETE',
      });
    }
  }

  return {
    getFirebaseUrl,
    setFirebaseUrl,
    listAll,
    savePlaylist,
    removePlaylist,
  };
})();
