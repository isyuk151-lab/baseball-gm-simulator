(() => {
  const $ = (id) => document.getElementById(id);

  // DOM 요소
  const lobbyView = $('lobbyView');
  const partyView = $('partyView');
  const roomBadge = $('roomBadge');
  const connectionDot = $('connectionDot');
  const roomCodeDisplay = $('roomCodeDisplay');
  const copyRoomLinkBtn = $('copyRoomLinkBtn');
  const leaveRoomBtn = $('leaveRoomBtn');

  const openDbSettingsBtn = $('openDbSettingsBtn');
  const dbSettingsModal = $('dbSettingsModal');
  const firebaseUrlInput = $('firebaseUrlInput');
  const saveDbSettingsBtn = $('saveDbSettingsBtn');

  const nicknameInput = $('nicknameInput');
  const colorPalette = $('colorPalette');
  const customColorInput = $('customColorInput');
  const createRoomBtn = $('createRoomBtn');
  const joinCodeInput = $('joinCodeInput');
  const joinRoomBtn = $('joinRoomBtn');

  const playerPlaceholder = $('playerPlaceholder');
  const playerLoadingOverlay = $('playerLoadingOverlay');
  const unmuteBanner = $('unmuteBanner');
  const syncStatusBadge = $('syncStatusBadge');
  const nowPlayingTitle = $('nowPlayingTitle');
  const nowPlayingMeta = $('nowPlayingMeta');
  const playPauseBtn = $('playPauseBtn');
  const prevTrackBtn = $('prevTrackBtn');
  const nextTrackBtn = $('nextTrackBtn');
  const shuffleBtn = $('shuffleBtn');
  const resyncBtn = $('resyncBtn');
  const pipToggleBtn = $('pipToggleBtn');

  const timeCurrent = $('timeCurrent');
  const timeDuration = $('timeDuration');
  const seekBarTrack = $('seekBarTrack');
  const seekBarFill = $('seekBarFill');
  const seekBarThumb = $('seekBarThumb');

  const fallbackPipBar = $('fallbackPipBar');
  const fallbackPipDrawer = $('fallbackPipDrawer');
  const fallbackPipSearchInput = $('fallbackPipSearchInput');
  const fallbackPipSearchBtn = $('fallbackPipSearchBtn');
  const fallbackPipSearchResults = $('fallbackPipSearchResults');
  const fallbackPipPlaylist = $('fallbackPipPlaylist');
  const fallbackPipProgressBg = $('fallbackPipProgressBg');
  const fallbackPipProgressFill = $('fallbackPipProgressFill');
  const fallbackPipTitle = $('fallbackPipTitle');
  const fallbackPipMuteBtn = $('fallbackPipMuteBtn');
  const fallbackPipVolume = $('fallbackPipVolume');
  const fallbackPipPrev = $('fallbackPipPrev');
  const fallbackPipPlay = $('fallbackPipPlay');
  const fallbackPipNext = $('fallbackPipNext');
  const fallbackPipListBtn = $('fallbackPipListBtn');
  const fallbackPipClose = $('fallbackPipClose');

  let pipWindow = null;
  let progressTimer = null;
  let isSeekingDrag = false;
  let draggedTrackIndex = null;

  const memberCount = $('memberCount');
  const membersList = $('membersList');
  const activityLog = $('activityLog');
  const danmakuOverlay = $('danmakuOverlay');
  const danmakuToggleBtn = $('danmakuToggleBtn');
  const chatList = $('chatList');
  const chatInput = $('chatInput');
  const chatSendBtn = $('chatSendBtn');

  let danmakuEnabled = true;
  let danmakuLaneIdx = 0;
  let selectedColor = localStorage.getItem('yt_party_color') || '#60a5fa';
  let pipDraggedIndex = null;

  const playlistSelect = $('playlistSelect');
  const newPlaylistBtn = $('newPlaylistBtn');
  const savePlaylistBtn = $('savePlaylistBtn');
  const openSavedPlaylistsBtn = $('openSavedPlaylistsBtn');
  const savedCountBadge = $('savedCountBadge');
  const deletePlaylistBtn = $('deletePlaylistBtn');

  const videoUrlInput = $('videoUrlInput');
  const addVideoUrlBtn = $('addVideoUrlBtn');
  const ytSearchInput = $('ytSearchInput');
  const ytSearchBtn = $('ytSearchBtn');
  const closeSearchBtn = $('closeSearchBtn');
  const searchResultsList = $('searchResultsList');
  const playlistSection = document.querySelector('.playlist-section');

  const trackCountLabel = $('trackCountLabel');
  const trackList = $('trackList');

  const savedPlaylistsModal = $('savedPlaylistsModal');
  const savedPlaylistsContainer = $('savedPlaylistsContainer');
  const toastContainer = $('toastContainer');

  // 초기화
  function init() {
    loadSavedNickname();
    initColorPicker();
    checkInviteUrl();
    bindEvents();
    setupSyncAndPlayer();
    refreshSavedCount();
  }

  function initColorPicker() {
    const applyColorUI = (color) => {
      selectedColor = color;
      localStorage.setItem('yt_party_color', color);
      customColorInput.value = color;
      colorPalette.querySelectorAll('.color-swatch').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.color.toLowerCase() === color.toLowerCase());
      });
    };

    applyColorUI(selectedColor);

    colorPalette.querySelectorAll('.color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => applyColorUI(btn.dataset.color));
    });

    customColorInput.addEventListener('input', (e) => {
      applyColorUI(e.target.value);
    });
  }

  function loadSavedNickname() {
    const saved = localStorage.getItem('yt_party_nickname');
    if (saved) nicknameInput.value = saved;
  }

  function getNickname() {
    const val = nicknameInput.value.trim();
    if (val) {
      localStorage.setItem('yt_party_nickname', val);
      return val;
    }
    return '익명 친구';
  }

  function checkInviteUrl() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      joinCodeInput.value = room.toUpperCase();
    }
  }

  function showToast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function openModal(modalEl) {
    modalEl.classList.remove('hidden');
  }

  function closeModal(modalEl) {
    modalEl.classList.add('hidden');
  }

  async function refreshSavedCount() {
    const list = await window.SavedPlaylistsStore.listAll();
    savedCountBadge.textContent = list.length;
  }

  function bindEvents() {
    // 모달 닫기
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal($(btn.dataset.close)));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', () => bg.closest('.modal').classList.add('hidden'));
    });

    // 클라우드 저장소(Firebase) 설정 모달
    openDbSettingsBtn.addEventListener('click', () => {
      firebaseUrlInput.value = window.SavedPlaylistsStore.getFirebaseUrl();
      openModal(dbSettingsModal);
    });

    saveDbSettingsBtn.addEventListener('click', async () => {
      window.SavedPlaylistsStore.setFirebaseUrl(firebaseUrlInput.value);
      closeModal(dbSettingsModal);
      await refreshSavedCount();
      showToast('서버 저장 설정이 반영되었습니다.', 'success');
    });

    // 방 만들기 / 입장하기
    createRoomBtn.addEventListener('click', async () => {
      createRoomBtn.disabled = true;
      createRoomBtn.textContent = '방 생성 중...';
      try {
        const code = await window.SyncEngine.createRoom(getNickname(), selectedColor);
        enterPartyView(code);
        showToast(`방(${code})이 생성되었습니다! 링크를 복사해 친구에게 보내세요.`, 'success');
      } catch (err) {
        showToast('방 생성 실패: ' + (err.message || err), 'error');
      } finally {
        createRoomBtn.disabled = false;
        createRoomBtn.textContent = '방 만들기';
      }
    });

    joinRoomBtn.addEventListener('click', async () => {
      const code = joinCodeInput.value.trim().toUpperCase();
      if (!code) {
        showToast('방 코드를 입력해주세요.', 'error');
        return;
      }
      joinRoomBtn.disabled = true;
      joinRoomBtn.textContent = '접속 중...';
      try {
        await window.SyncEngine.joinRoom(code, getNickname(), selectedColor);
        enterPartyView(code);
        showToast(`방(${code})에 입장했습니다!`, 'success');
      } catch (err) {
        showToast(err.message || '방 입장에 실패했습니다.', 'error');
      } finally {
        joinRoomBtn.disabled = false;
        joinRoomBtn.textContent = '입장';
      }
    });

    joinCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinRoomBtn.click();
    });

    // 초대 링크 복사 & 방 나가기
    copyRoomLinkBtn.addEventListener('click', async () => {
      const code = window.SyncEngine.getRoomCode();
      const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast('초대 링크가 클립보드에 복사되었습니다!', 'success');
      } catch {
        prompt('아래 링크를 복사해서 친구에게 보내세요:', url);
      }
    });

    leaveRoomBtn.addEventListener('click', () => {
      exitToLobby();
    });

    // 채팅 & 날아가는 코멘트 전송
    function sendChatMessage(inputEl) {
      const text = inputEl.value.trim();
      if (!text) return;
      window.SyncEngine.dispatchAction({ type: 'SEND_CHAT', text });
      inputEl.value = '';
    }

    chatSendBtn.addEventListener('click', () => sendChatMessage(chatInput));
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChatMessage(chatInput);
    });

    danmakuToggleBtn.addEventListener('click', () => {
      danmakuEnabled = !danmakuEnabled;
      danmakuToggleBtn.textContent = danmakuEnabled ? '💬 탄막 ON' : '💬 탄막 OFF';
      if (!danmakuEnabled) danmakuOverlay.innerHTML = '';
    });

    // 유튜브식 재생바 클릭 / 드래그 탐색
    function seekByClientX(clientX, trackEl) {
      const duration = window.PlayerSync.getDuration();
      if (!duration || duration <= 0) return;
      const rect = trackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetTime = ratio * duration;
      const state = window.SyncEngine.getState();
      if (!state.playback.videoId) return;

      seekBarFill.style.width = `${ratio * 100}%`;
      seekBarThumb.style.left = `${ratio * 100}%`;
      timeCurrent.textContent = formatTime(targetTime);

      window.SyncEngine.dispatchAction({
        type: 'SEEK',
        currentTime: targetTime,
        state: state.playback.state === 'idle' ? 'playing' : state.playback.state,
      });
    }

    seekBarTrack.addEventListener('pointerdown', (e) => {
      isSeekingDrag = true;
      seekBarTrack.setPointerCapture(e.pointerId);
      seekByClientX(e.clientX, seekBarTrack);
    });

    seekBarTrack.addEventListener('pointermove', (e) => {
      if (!isSeekingDrag) return;
      const duration = window.PlayerSync.getDuration();
      if (!duration || duration <= 0) return;
      const rect = seekBarTrack.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      seekBarFill.style.width = `${ratio * 100}%`;
      seekBarThumb.style.left = `${ratio * 100}%`;
      timeCurrent.textContent = formatTime(ratio * duration);
    });

    seekBarTrack.addEventListener('pointerup', (e) => {
      if (!isSeekingDrag) return;
      isSeekingDrag = false;
      seekByClientX(e.clientX, seekBarTrack);
    });

    // 스포티파이식 얇은 미니바 PiP 토글
    shuffleBtn.addEventListener('click', () => window.SyncEngine.dispatchAction({ type: 'TOGGLE_SHUFFLE' }));
    pipToggleBtn.addEventListener('click', togglePip);
    fallbackPipPrev.addEventListener('click', () => window.SyncEngine.dispatchAction({ type: 'PREV_TRACK' }));
    fallbackPipNext.addEventListener('click', () => window.SyncEngine.dispatchAction({ type: 'NEXT_TRACK' }));
    fallbackPipPlay.addEventListener('click', () => playPauseBtn.click());
    fallbackPipListBtn.addEventListener('click', () => {
      fallbackPipDrawer.classList.toggle('hidden');
      fallbackPipListBtn.textContent = fallbackPipDrawer.classList.contains('hidden') ? '▲' : '▼';
    });
    fallbackPipSearchBtn.addEventListener('click', () =>
      runPipSearch(fallbackPipSearchInput, fallbackPipSearchBtn, fallbackPipSearchResults, document)
    );
    fallbackPipSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        runPipSearch(fallbackPipSearchInput, fallbackPipSearchBtn, fallbackPipSearchResults, document);
      }
    });
    fallbackPipMuteBtn.addEventListener('click', () => {
      const muted = window.PlayerSync.toggleMute();
      fallbackPipMuteBtn.textContent = muted ? '🔇' : '🔊';
      fallbackPipVolume.value = muted ? 0 : window.PlayerSync.getVolume();
    });
    fallbackPipVolume.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      window.PlayerSync.setVolume(v);
      fallbackPipMuteBtn.textContent = v === 0 ? '🔇' : '🔊';
    });
    fallbackPipClose.addEventListener('click', () => {
      fallbackPipBar.classList.add('hidden');
      pipToggleBtn.textContent = '🗗 미니바 PiP';
    });
    fallbackPipProgressBg.addEventListener('click', (e) => seekByClientX(e.clientX, fallbackPipProgressBg));

    // 플레이어 컨트롤
    unmuteBanner.addEventListener('click', () => {
      window.PlayerSync.unmute();
    });

    playPauseBtn.addEventListener('click', () => {
      const state = window.SyncEngine.getState();
      if (!state.playback.videoId) {
        const activePl = getActivePlaylist(state);
        if (activePl && activePl.tracks.length > 0) {
          window.SyncEngine.dispatchAction({
            type: 'PLAY_TRACK',
            playlistId: activePl.id,
            trackIndex: 0,
          });
        } else {
          showToast('플레이리스트에 먼저 곡을 추가해주세요.');
        }
        return;
      }

      const nextPlayState = state.playback.state === 'playing' ? 'paused' : 'playing';
      window.SyncEngine.dispatchAction({
        type: 'SET_PLAYBACK',
        state: nextPlayState,
        currentTime: window.PlayerSync.getCurrentTime(),
      });
    });

    prevTrackBtn.addEventListener('click', () => {
      window.SyncEngine.dispatchAction({ type: 'PREV_TRACK' });
    });

    nextTrackBtn.addEventListener('click', () => {
      window.SyncEngine.dispatchAction({ type: 'NEXT_TRACK' });
    });

    resyncBtn.addEventListener('click', () => {
      const state = window.SyncEngine.getState();
      window.PlayerSync.applyRemotePlayback(state.playback);
      showToast('현재 방 재생 위치와 동기화했습니다.');
    });

    // 플레이리스트 관리
    playlistSelect.addEventListener('change', () => {
      window.SyncEngine.dispatchAction({
        type: 'SELECT_PLAYLIST',
        playlistId: playlistSelect.value,
      });
    });

    newPlaylistBtn.addEventListener('click', () => {
      const name = prompt('새 플레이리스트 이름을 입력하세요:', '새 플레이리스트');
      if (!name || !name.trim()) return;
      window.SyncEngine.dispatchAction({
        type: 'CREATE_PLAYLIST',
        name: name.trim(),
      });
    });

    deletePlaylistBtn.addEventListener('click', () => {
      const state = window.SyncEngine.getState();
      if (state.playlists.length <= 1) {
        showToast('최소 1개의 플레이리스트는 남아있어야 합니다.', 'error');
        return;
      }
      if (confirm('현재 선택한 플레이리스트를 삭제할까요?')) {
        window.SyncEngine.dispatchAction({
          type: 'DELETE_PLAYLIST',
          playlistId: state.activePlaylistId,
        });
      }
    });

    // 현재 플리 저장
    savePlaylistBtn.addEventListener('click', async () => {
      const state = window.SyncEngine.getState();
      const activePl = getActivePlaylist(state);
      if (!activePl || activePl.tracks.length === 0) {
        showToast('저장할 곡이 없습니다. 먼저 곡을 추가해주세요.', 'error');
        return;
      }
      const customName = prompt('저장할 플레이리스트 이름을 확인하세요:', activePl.name);
      if (!customName || !customName.trim()) return;

      savePlaylistBtn.disabled = true;
      try {
        await window.SavedPlaylistsStore.savePlaylist({
          name: customName.trim(),
          tracks: activePl.tracks,
        });
        await refreshSavedCount();
        const isCloud = Boolean(window.SavedPlaylistsStore.getFirebaseUrl());
        showToast(
          isCloud
            ? `"${customName.trim()}" 플리가 서버에 저장되었습니다!`
            : `"${customName.trim()}" 플리가 저장되었습니다! (저장된 플리에서 선택 가능)`,
          'success'
        );
      } catch (err) {
        showToast('저장 중 오류: ' + err.message, 'error');
      } finally {
        savePlaylistBtn.disabled = false;
      }
    });

    // 저장된 플리 목록 열기
    openSavedPlaylistsBtn.addEventListener('click', async () => {
      openModal(savedPlaylistsModal);
      await renderSavedPlaylistsModal();
    });

    // 추가 탭 전환 (링크 / 검색)
    document.querySelectorAll('.add-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.add-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.tab;
        $('tabUrl').classList.toggle('hidden', target !== 'url');
        $('tabSearch').classList.toggle('hidden', target !== 'search');
        if (target !== 'search') {
          playlistSection?.classList.remove('searching');
        } else if (!searchResultsList.classList.contains('hidden')) {
          playlistSection?.classList.add('searching');
        }
      });
    });

    closeSearchBtn.addEventListener('click', () => {
      searchResultsList.classList.add('hidden');
      closeSearchBtn.classList.add('hidden');
      playlistSection?.classList.remove('searching');
    });

    // URL로 곡/재생목록 추가
    addVideoUrlBtn.addEventListener('click', handleAddByUrl);
    videoUrlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleAddByUrl();
    });

    // 로그인 없는 유튜브 검색
    ytSearchBtn.addEventListener('click', handleSearch);
    ytSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleSearch();
    });
  }

  async function renderSavedPlaylistsModal() {
    savedPlaylistsContainer.innerHTML = '<p class="muted">불러오는 중...</p>';
    const list = await window.SavedPlaylistsStore.listAll();
    savedCountBadge.textContent = list.length;

    if (list.length === 0) {
      savedPlaylistsContainer.innerHTML =
        '<p class="muted">저장된 플레이리스트가 없습니다. 상단의 "💾 플리 저장" 버튼을 눌러 저장해 보세요!</p>';
      return;
    }

    savedPlaylistsContainer.innerHTML = '';
    list.forEach((pl) => {
      const thumb = pl.tracks?.[0]?.thumbnail || '';
      const dateStr = pl.savedAt ? new Date(pl.savedAt).toLocaleDateString('ko-KR') : '';
      const card = document.createElement('div');
      card.className = 'yt-pl-card';
      card.innerHTML = `
        <img src="${thumb}" alt="" />
        <div class="info">
          <div class="title">${escapeHtml(pl.name)}</div>
          <div class="count">${pl.tracks?.length || 0}곡 ${dateStr ? `· ${dateStr}` : ''}</div>
        </div>
        <div class="yt-pl-actions">
          <button class="btn btn-primary btn-sm load-btn">듣기</button>
          <button class="btn btn-ghost btn-sm danger del-btn">삭제</button>
        </div>
      `;

      card.querySelector('.load-btn').addEventListener('click', () => {
        window.SyncEngine.dispatchAction({
          type: 'IMPORT_PLAYLIST',
          name: pl.name,
          tracks: pl.tracks || [],
        });
        closeModal(savedPlaylistsModal);
        showToast(`"${pl.name}" (${pl.tracks?.length || 0}곡)을 방에 불러왔습니다!`, 'success');
      });

      card.querySelector('.del-btn').addEventListener('click', async () => {
        if (!confirm(`"${pl.name}" 저장된 플리를 삭제할까요?`)) return;
        await window.SavedPlaylistsStore.removePlaylist(pl.savedId);
        await renderSavedPlaylistsModal();
        showToast('저장된 플리가 삭제되었습니다.');
      });

      savedPlaylistsContainer.appendChild(card);
    });
  }

  async function handleAddByUrl() {
    const raw = videoUrlInput.value.trim();
    if (!raw) return;

    const parsed = window.YouTubeAPI.parseYouTubeUrl(raw);
    if (!parsed) {
      showToast('올바른 유튜브 영상 또는 재생목록 링크를 입력해주세요.', 'error');
      return;
    }

    const state = window.SyncEngine.getState();
    addVideoUrlBtn.disabled = true;
    addVideoUrlBtn.textContent = '로딩';

    try {
      if (parsed.type === 'playlist') {
        showToast('유튜브 재생목록에서 곡 정보를 가져오는 중입니다...');
        const tracks = await window.YouTubeAPI.fetchPlaylistTracks(parsed.listId);
        window.SyncEngine.dispatchAction({
          type: 'ADD_TRACKS',
          playlistId: state.activePlaylistId,
          tracks,
        });
        showToast(`재생목록에서 ${tracks.length}곡을 추가했습니다!`, 'success');
      } else {
        const meta = await window.YouTubeAPI.fetchVideoMetadata(parsed.videoId);
        if (parsed.isLive) meta.isLive = true;
        window.SyncEngine.dispatchAction({
          type: 'ADD_TRACKS',
          playlistId: state.activePlaylistId,
          tracks: [meta],
        });
      }
      videoUrlInput.value = '';
    } catch (err) {
      showToast(err.message || '영상을 추가하지 못했습니다.', 'error');
    } finally {
      addVideoUrlBtn.disabled = false;
      addVideoUrlBtn.textContent = '추가';
    }
  }

  async function handleSearch() {
    const q = ytSearchInput.value.trim();
    if (!q) return;

    // 혹시 검색창에 유튜브 URL을 바로 붙여넣은 경우 처리
    const parsed = window.YouTubeAPI.parseYouTubeUrl(q);
    if (parsed) {
      videoUrlInput.value = q;
      ytSearchInput.value = '';
      await handleAddByUrl();
      return;
    }

    ytSearchBtn.disabled = true;
    ytSearchBtn.textContent = '검색 중';
    searchResultsList.innerHTML = '';
    searchResultsList.classList.remove('hidden');
    closeSearchBtn.classList.remove('hidden');
    playlistSection?.classList.add('searching');

    try {
      const results = await window.YouTubeAPI.searchVideos(q);
      if (results.length === 0) {
        searchResultsList.innerHTML = '<li class="muted">검색 결과가 없습니다.</li>';
        return;
      }

      results.forEach((item) => {
        const li = document.createElement('li');
        li.className = 'search-result-item';
        li.innerHTML = `
          <img src="${item.thumbnail}" alt="" />
          <div class="search-result-info">
            <div class="title">${escapeHtml(item.title)}</div>
            <div class="channel">${escapeHtml(item.channelTitle)}</div>
          </div>
          <button class="btn btn-xs btn-primary">추가</button>
        `;
        li.addEventListener('click', () => {
          const state = window.SyncEngine.getState();
          window.SyncEngine.dispatchAction({
            type: 'ADD_TRACKS',
            playlistId: state.activePlaylistId,
            tracks: [item],
          });
          showToast(`"${item.title}" 추가됨`, 'success');
        });
        searchResultsList.appendChild(li);
      });
    } catch {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
      searchResultsList.innerHTML = `
        <li class="muted" style="padding:8px;">
          공개 검색 서버 응답이 지연되고 있습니다.
          <a href="${ytUrl}" target="_blank" rel="noopener" style="color:#93c5fd;margin-left:4px;">유튜브에서 직접 검색 ↗</a>
        </li>
      `;
    } finally {
      ytSearchBtn.disabled = false;
      ytSearchBtn.textContent = '검색';
    }
  }

  function setupSyncAndPlayer() {
    window.SyncEngine.initCallbacks({
      onConnectionChange: (status, code) => {
        roomCodeDisplay.textContent = `방 코드: ${code}`;
        connectionDot.className = 'status-dot ' + (status === 'connected' ? 'connected' : 'error');
      },
      onStateChange: (state, meta) => {
        renderRoomState(state);
        window.PlayerSync.applyRemotePlayback(state.playback, meta?.reason);
      },
      onLog: (text) => {
        appendLog(text);
      },
      onError: (msg) => {
        showToast(msg, 'error');
      },
      onChatMessage: (chat, state) => {
        renderChatList(state.chats || []);
        spawnDanmaku(chat);
      },
      onKicked: (reason) => {
        exitToLobby();
        alert(reason || '방장에 의해 방에서 퇴장되었습니다.');
      },
    });

    window.PlayerSync.init({
      onLocalPlayPause: (playState, currentTime) => {
        window.SyncEngine.dispatchAction({
          type: 'SET_PLAYBACK',
          state: playState,
          currentTime,
        });
      },
      onTrackEnded: () => {
        if (window.SyncEngine.getIsHost()) {
          window.SyncEngine.dispatchAction({ type: 'NEXT_TRACK' });
        }
      },
      onAutoplayMuted: () => {
        unmuteBanner.classList.remove('hidden');
      },
      onUnmuted: () => {
        unmuteBanner.classList.add('hidden');
      },
      onPlayerError: (msg) => {
        playerLoadingOverlay.classList.add('hidden');
        showToast(msg, 'error');
      },
      onLoadingChange: (isLoading, videoId) => {
        if (isLoading && videoId) {
          playerLoadingOverlay.style.backgroundImage = `url("https://i.ytimg.com/vi/${videoId}/hqdefault.jpg")`;
          playerLoadingOverlay.classList.remove('hidden');
        } else {
          playerLoadingOverlay.classList.add('hidden');
        }
      },
    });
  }

  function enterPartyView(code) {
    lobbyView.classList.add('hidden');
    partyView.classList.remove('hidden');
    roomBadge.classList.remove('hidden');
    roomCodeDisplay.textContent = `방 코드: ${code}`;
    startProgressLoop();
  }

  function formatTime(sec) {
    if (!sec || !isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function startProgressLoop() {
    stopProgressLoop();
    progressTimer = setInterval(updateProgressUI, 250);
  }

  function stopProgressLoop() {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  }

  function updateProgressUI() {
    if (isSeekingDrag) return;
    const state = window.SyncEngine.getState();
    const hasVideo = Boolean(state.playback.videoId);
    const duration = hasVideo ? window.PlayerSync.getDuration() : 0;
    const current = hasVideo ? window.PlayerSync.getCurrentTime() : 0;
    const pct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;

    timeCurrent.textContent = formatTime(current);
    timeDuration.textContent = formatTime(duration);
    seekBarFill.style.width = `${pct}%`;
    seekBarThumb.style.left = `${pct}%`;

    fallbackPipProgressFill.style.width = `${pct}%`;
    if (pipWindow && !pipWindow.closed) {
      const pipFill = pipWindow.document.getElementById('docPipProgressFill');
      if (pipFill) pipFill.style.width = `${pct}%`;
    }
  }

  async function togglePip() {
    // 1) 이미 열려 있으면 닫기
    if (pipWindow && !pipWindow.closed) {
      closePip();
      return;
    }
    if (!fallbackPipBar.classList.contains('hidden')) {
      fallbackPipBar.classList.add('hidden');
      pipToggleBtn.textContent = '🗗 미니바 PiP';
      return;
    }

    // 2) Chrome/Edge Document Picture-in-Picture API 지원 시 (화면 최상단 얇은 바)
    if ('documentPictureInPicture' in window) {
      try {
        pipWindow = await window.documentPictureInPicture.requestWindow({
          width: 320,
          height: 50,
        });

        const currentVol = window.PlayerSync.getVolume();
        const doc = pipWindow.document;
        doc.head.innerHTML = `
          <meta charset="UTF-8" />
          <title>YT Sync Mini Bar</title>
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              font-family: 'Noto Sans KR', -apple-system, BlinkMacSystemFont, sans-serif;
              background: #14171f;
              color: #fff;
              height: 100vh;
              display: flex;
              flex-direction: column;
              justify-content: flex-end;
              overflow: hidden;
              user-select: none;
            }
            /* 위로 늘리면(높이 90px 이상) 나타나는 재생목록 */
            .playlist-drawer {
              display: none;
              flex: 1;
              min-height: 0;
              overflow-y: auto;
              border-bottom: 1px solid #2a2f3d;
              padding: 6px;
              list-style: none;
              flex-direction: column;
              gap: 3px;
            }
            /* 더 위로 늘리면(높이 210px 이상) 나타나는 유튜브 검색창 */
            .pip-search-box {
              display: none;
              flex-direction: column;
              border-bottom: 1px solid #2a2f3d;
              padding: 6px;
              gap: 5px;
              flex-shrink: 0;
            }
            .pip-search-row {
              display: flex;
              gap: 5px;
            }
            .pip-search-row input {
              flex: 1;
              min-width: 0;
              background: #0f1117;
              border: 1px solid #2e3444;
              color: #fff;
              padding: 5px 8px;
              border-radius: 6px;
              font-size: 12px;
              outline: none;
            }
            .pip-search-row button {
              width: auto;
              height: auto;
              padding: 5px 10px;
              border-radius: 6px;
              background: #ff3b5c;
              color: #fff;
              font-weight: 600;
              font-size: 11.5px;
            }
            .pip-search-results {
              list-style: none;
              max-height: 92px;
              overflow-y: auto;
              display: flex;
              flex-direction: column;
              gap: 3px;
            }
            .pip-search-results.hidden { display: none; }
            /* PiP에서 검색 결과 열렸을 때 플리를 잠시 줄이고 검색 결과를 크게 표시 */
            body.searching .pip-search-box {
              flex: 1;
              min-height: 0;
            }
            body.searching .pip-search-results {
              flex: 1;
              max-height: none;
            }
            body.searching .playlist-drawer {
              flex: 0 0 auto;
              max-height: 54px;
            }
            .pip-search-results li {
              font-size: 11.5px;
              padding: 4px 7px;
              border-radius: 4px;
              background: #1d212d;
              color: #e2e8f0;
              cursor: pointer;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .pip-search-results li:hover { background: #2b3142; }
            @media (min-height: 90px) {
              .playlist-drawer {
                display: flex;
              }
            }
            @media (min-height: 210px) {
              .pip-search-box {
                display: flex;
              }
            }
            /* 아주 크게 늘렸을 때(높이 360px 이상) 나타나는 채팅 내역 + 채팅창 */
            .pip-chat-box {
              display: none;
              flex-direction: column;
              flex: 1;
              min-height: 110px;
              border-bottom: 1px solid #2a2f3d;
              padding: 6px;
              gap: 5px;
            }
            @media (min-height: 360px) {
              .pip-chat-box {
                display: flex;
              }
              .playlist-drawer {
                max-height: 120px;
              }
            }
            .pip-chat-list {
              flex: 1;
              min-height: 0;
              overflow-y: auto;
              list-style: none;
              display: flex;
              flex-direction: column;
              gap: 4px;
              font-size: 11.5px;
            }
            .pip-chat-list li {
              color: #e2e8f0;
              line-height: 1.35;
              word-break: break-word;
            }
            .pip-chat-list .sender {
              color: #93c5fd;
              font-weight: 700;
              margin-right: 5px;
            }
            .pip-chat-row {
              display: flex;
              gap: 5px;
              flex-shrink: 0;
            }
            .pip-chat-row input {
              flex: 1;
              min-width: 0;
              background: #0f1117;
              border: 1px solid #2e3444;
              color: #fff;
              padding: 5px 8px;
              border-radius: 6px;
              font-size: 11.5px;
              outline: none;
            }
            .pip-chat-row button {
              width: auto;
              height: auto;
              padding: 5px 10px;
              border-radius: 6px;
              background: #3b82f6;
              color: #fff;
              font-weight: 600;
              font-size: 11.5px;
            }
            .playlist-drawer li {
              font-size: 12px;
              padding: 4px 7px;
              border-radius: 5px;
              cursor: grab;
              color: #9aa2b5;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 6px;
            }
            .playlist-drawer li .pip-pl-title {
              flex: 1;
              min-width: 0;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .playlist-drawer li .pip-pl-del {
              width: 18px;
              height: 18px;
              font-size: 11px;
              color: #94a3b8;
              border-radius: 4px;
              flex-shrink: 0;
            }
            .playlist-drawer li .pip-pl-del:hover {
              background: rgba(239, 68, 68, 0.28);
              color: #fca5a5;
            }
            .playlist-drawer li.dragging { opacity: 0.4; }
            .playlist-drawer li.drag-over { border-top: 2px solid #1db954; }
            .playlist-drawer li:hover {
              background: #252a38;
              color: #fff;
            }
            .playlist-drawer li.active {
              background: rgba(29, 185, 84, 0.16);
              color: #1db954;
              font-weight: 600;
            }
            .progress-bg {
              width: 100%;
              height: 4px;
              background: #2b3040;
              cursor: pointer;
              flex-shrink: 0;
            }
            .progress-fill {
              width: 0%;
              height: 100%;
              background: #1db954;
              transition: width 0.2s linear;
            }
            .bar {
              height: 46px;
              min-width: 0;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 6px;
              padding: 0 8px;
            }
            .title {
              flex: 1;
              min-width: 0;
              font-size: 12.5px;
              font-weight: 600;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .volume-wrap {
              display: flex;
              align-items: center;
              gap: 3px;
              flex-shrink: 0;
            }
            .vol-slider {
              width: 42px;
              height: 3px;
              accent-color: #1db954;
              cursor: pointer;
            }
            .controls {
              display: flex;
              align-items: center;
              gap: 3px;
              flex-shrink: 0;
            }
            button {
              border: none;
              background: transparent;
              color: #cbd5e1;
              width: 28px;
              height: 28px;
              border-radius: 50%;
              cursor: pointer;
              font-size: 13px;
              display: grid;
              place-items: center;
              flex-shrink: 0;
            }
            button:hover { background: rgba(255,255,255,0.12); color: #fff; }
            button.play { background: #1db954; color: #000; font-weight: 700; }
            button.play:hover { background: #1ed760; }
            button.active-toggle { color: #1db954; background: rgba(29,185,84,0.16); }
            /* 좁아질수록 슬라이더 숨기고, 브라우저 최소 크기에서도 제목 + ⏮ ▶ ⏭ 아이콘이 예쁘게 유지되도록 설정 */
            @media (max-width: 300px) {
              .vol-slider { display: none; }
            }
            @media (max-width: 265px) {
              .volume-wrap { display: none; }
              .bar {
                height: 44px;
                padding: 0 10px;
                gap: 8px;
              }
              .title {
                font-size: 12px;
              }
              .controls {
                gap: 4px;
              }
              .controls button {
                width: 28px;
                height: 28px;
                font-size: 13px;
              }
            }
          </style>
        `;

        doc.body.innerHTML = `
          <div class="pip-chat-box">
            <ul id="docPipChatList" class="pip-chat-list"></ul>
            <div class="pip-chat-row">
              <input id="docPipChatInput" type="text" placeholder="채팅 / 날아가는 코멘트 입력..." maxlength="120" />
              <button id="docPipChatSend">전송</button>
            </div>
          </div>
          <div class="pip-search-box">
            <div class="pip-search-row">
              <input id="docPipSearchInput" type="text" placeholder="유튜브 검색 또는 링크 붙여넣기..." />
              <button id="docPipSearchBtn">검색</button>
              <button id="docPipSearchClose" style="display:none;background:#2b3040;color:#cbd5e1;" title="검색 닫기">✕</button>
            </div>
            <ul id="docPipSearchResults" class="pip-search-results hidden"></ul>
          </div>
          <ul class="playlist-drawer" id="docPipPlaylist"></ul>
          <div class="progress-bg" id="docPipProgressBg">
            <div class="progress-fill" id="docPipProgressFill"></div>
          </div>
          <div class="bar">
            <div class="title" id="docPipTitle">재생 중인 곡 없음</div>
            <div class="volume-wrap">
              <button id="docPipMute" title="음소거/해제">${currentVol === 0 ? '🔇' : '🔊'}</button>
              <input id="docPipVol" class="vol-slider" type="range" min="0" max="100" value="${currentVol}" title="음량 조절" />
            </div>
            <div class="controls">
              <button id="docPipPrev" title="이전 곡">⏮</button>
              <button id="docPipPlay" class="play" title="재생/일시정지">▶</button>
              <button id="docPipNext" title="다음 곡">⏭</button>
            </div>
          </div>
        `;

        const docChatInput = doc.getElementById('docPipChatInput');
        const docChatSend = doc.getElementById('docPipChatSend');
        const sendPipChat = () => {
          const text = docChatInput.value.trim();
          if (!text) return;
          window.SyncEngine.dispatchAction({ type: 'SEND_CHAT', text });
          docChatInput.value = '';
        };
        docChatSend.addEventListener('click', sendPipChat);
        docChatInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') sendPipChat();
        });

        const docSearchInput = doc.getElementById('docPipSearchInput');
        const docSearchBtn = doc.getElementById('docPipSearchBtn');
        const docSearchClose = doc.getElementById('docPipSearchClose');
        const docSearchResults = doc.getElementById('docPipSearchResults');
        docSearchBtn.addEventListener('click', () =>
          runPipSearch(docSearchInput, docSearchBtn, docSearchResults, doc, docSearchClose)
        );
        docSearchInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            runPipSearch(docSearchInput, docSearchBtn, docSearchResults, doc, docSearchClose);
          }
        });
        docSearchClose.addEventListener('click', () => {
          docSearchResults.classList.add('hidden');
          docSearchClose.style.display = 'none';
          doc.body.classList.remove('searching');
        });

        const muteBtn = doc.getElementById('docPipMute');
        const volSlider = doc.getElementById('docPipVol');

        muteBtn.addEventListener('click', () => {
          const muted = window.PlayerSync.toggleMute();
          muteBtn.textContent = muted ? '🔇' : '🔊';
          volSlider.value = muted ? 0 : window.PlayerSync.getVolume();
        });
        volSlider.addEventListener('input', (e) => {
          const v = Number(e.target.value);
          window.PlayerSync.setVolume(v);
          muteBtn.textContent = v === 0 ? '🔇' : '🔊';
        });

        doc.getElementById('docPipPrev').addEventListener('click', () => {
          window.SyncEngine.dispatchAction({ type: 'PREV_TRACK' });
        });
        doc.getElementById('docPipPlay').addEventListener('click', () => {
          playPauseBtn.click();
        });
        doc.getElementById('docPipNext').addEventListener('click', () => {
          window.SyncEngine.dispatchAction({ type: 'NEXT_TRACK' });
        });
        doc.getElementById('docPipProgressBg').addEventListener('click', (e) => {
          const duration = window.PlayerSync.getDuration();
          if (!duration || duration <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const state = window.SyncEngine.getState();
          if (!state.playback.videoId) return;
          window.SyncEngine.dispatchAction({
            type: 'SEEK',
            currentTime: ratio * duration,
            state: state.playback.state === 'idle' ? 'playing' : state.playback.state,
          });
        });

        pipWindow.addEventListener('pagehide', () => {
          pipWindow = null;
          pipToggleBtn.textContent = '🗗 미니바 PiP';
        });

        pipToggleBtn.textContent = '✕ 미니바 닫기';
        syncPipContent(window.SyncEngine.getState());
        updateProgressUI();
        return;
      } catch (err) {
        console.warn('Document PiP 실패, 폴백 바 사용:', err);
      }
    }

    // 3) 미지원 브라우저 폴백: 화면 하단 얇은 미니바
    const currentVol = window.PlayerSync.getVolume();
    fallbackPipVolume.value = currentVol;
    fallbackPipMuteBtn.textContent = currentVol === 0 ? '🔇' : '🔊';
    fallbackPipBar.classList.remove('hidden');
    pipToggleBtn.textContent = '✕ 미니바 닫기';
    syncPipContent(window.SyncEngine.getState());
    updateProgressUI();
  }

  function closePip() {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
    }
    pipWindow = null;
    fallbackPipBar.classList.add('hidden');
    pipToggleBtn.textContent = '🗗 미니바 PiP';
  }

  async function runPipSearch(inputEl, btnEl, resultsEl, targetDoc, closeBtnEl = null) {
    const q = inputEl.value.trim();
    if (!q) return;
    const parsed = window.YouTubeAPI.parseYouTubeUrl(q);
    if (parsed) {
      btnEl.disabled = true;
      try {
        const state = window.SyncEngine.getState();
        if (parsed.type === 'playlist') {
          const tracks = await window.YouTubeAPI.fetchPlaylistTracks(parsed.listId);
          window.SyncEngine.dispatchAction({ type: 'ADD_TRACKS', playlistId: state.activePlaylistId, tracks });
        } else {
          const meta = await window.YouTubeAPI.fetchVideoMetadata(parsed.videoId);
          if (parsed.isLive) meta.isLive = true;
          window.SyncEngine.dispatchAction({ type: 'ADD_TRACKS', playlistId: state.activePlaylistId, tracks: [meta] });
        }
        inputEl.value = '';
      } finally {
        btnEl.disabled = false;
      }
      return;
    }

    btnEl.disabled = true;
    btnEl.textContent = '...';
    resultsEl.classList.remove('hidden');
    if (closeBtnEl) closeBtnEl.style.display = 'inline-block';
    targetDoc.body?.classList?.add('searching');
    resultsEl.innerHTML = '<li>검색 중...</li>';

    try {
      const items = await window.YouTubeAPI.searchVideos(q);
      resultsEl.innerHTML = '';
      if (items.length === 0) {
        resultsEl.innerHTML = '<li>검색 결과가 없습니다.</li>';
        return;
      }
      items.forEach((item) => {
        const li = targetDoc.createElement('li');
        li.textContent = `+ ${item.title}`;
        li.title = item.title;
        li.addEventListener('click', () => {
          const state = window.SyncEngine.getState();
          window.SyncEngine.dispatchAction({
            type: 'ADD_TRACKS',
            playlistId: state.activePlaylistId,
            tracks: [item],
          });
          showToast(`"${item.title}" 추가됨`, 'success');
        });
        resultsEl.appendChild(li);
      });
    } catch {
      resultsEl.innerHTML = '<li>검색 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.</li>';
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = '검색';
    }
  }

  function renderPipPlaylist(ulEl, state, targetDoc) {
    if (!ulEl) return;
    const activePl = getActivePlaylist(state);
    const tracks = activePl?.tracks || [];
    ulEl.innerHTML = '';

    if (tracks.length === 0) {
      const empty = targetDoc.createElement('li');
      empty.textContent = '플레이리스트가 비어 있습니다.';
      ulEl.appendChild(empty);
      return;
    }

    tracks.forEach((track, idx) => {
      const isPlaying =
        state.playback.playlistId === activePl.id &&
        state.playback.trackIndex === idx &&
        state.playback.videoId === track.videoId;
      const li = targetDoc.createElement('li');
      if (isPlaying) li.className = 'active';
      li.draggable = true;

      const titleSpan = targetDoc.createElement('span');
      titleSpan.className = 'pip-pl-title';
      titleSpan.textContent = `${isPlaying ? '▶ ' : `${idx + 1}. `}${track.title}`;
      titleSpan.title = `${track.title} (드래그하여 순서 변경)`;

      const delBtn = targetDoc.createElement('button');
      delBtn.className = 'pip-pl-del';
      delBtn.textContent = '✕';
      delBtn.title = '곡 삭제';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.SyncEngine.dispatchAction({
          type: 'REMOVE_TRACK',
          playlistId: activePl.id,
          index: idx,
        });
      });

      li.appendChild(titleSpan);
      li.appendChild(delBtn);

      li.addEventListener('dragstart', () => {
        pipDraggedIndex = idx;
        li.classList.add('dragging');
      });
      li.addEventListener('dragend', () => {
        pipDraggedIndex = null;
        li.classList.remove('dragging');
      });
      li.addEventListener('dragover', (e) => {
        e.preventDefault();
        li.classList.add('drag-over');
      });
      li.addEventListener('dragleave', () => {
        li.classList.remove('drag-over');
      });
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        li.classList.remove('drag-over');
        if (pipDraggedIndex !== null && pipDraggedIndex !== idx) {
          window.SyncEngine.dispatchAction({
            type: 'MOVE_TRACK',
            playlistId: activePl.id,
            fromIndex: pipDraggedIndex,
            toIndex: idx,
          });
        }
      });

      li.addEventListener('click', (e) => {
        if (e.target.closest('.pip-pl-del')) return;
        window.SyncEngine.dispatchAction({
          type: 'PLAY_TRACK',
          playlistId: activePl.id,
          trackIndex: idx,
        });
      });
      ulEl.appendChild(li);
    });
  }

  function syncPipContent(state) {
    const pb = state.playback;
    let titleText = '재생 중인 곡 없음';
    if (pb.videoId) {
      const playingPl = state.playlists.find((p) => p.id === pb.playlistId);
      const currentTrack = playingPl?.tracks[pb.trackIndex];
      titleText = currentTrack ? currentTrack.title : `YouTube (${pb.videoId})`;
    }
    const isPlaying = pb.state === 'playing';
    const playIcon = isPlaying ? '⏸' : '▶';

    fallbackPipTitle.textContent = titleText;
    fallbackPipPlay.textContent = playIcon;
    renderPipPlaylist(fallbackPipPlaylist, state, document);

    if (pipWindow && !pipWindow.closed) {
      const docTitle = pipWindow.document.getElementById('docPipTitle');
      const docPlay = pipWindow.document.getElementById('docPipPlay');
      const docList = pipWindow.document.getElementById('docPipPlaylist');
      if (docTitle) docTitle.textContent = titleText;
      if (docPlay) docPlay.textContent = playIcon;
      renderPipPlaylist(docList, state, pipWindow.document);
      renderPipChatList(state.chats || []);
    }
  }

  function exitToLobby() {
    window.SyncEngine.cleanup();
    window.PlayerSync.applyRemotePlayback(null);
    stopProgressLoop();
    closePip();
    partyView.classList.add('hidden');
    roomBadge.classList.add('hidden');
    lobbyView.classList.remove('hidden');
    activityLog.innerHTML = '';
    chatList.innerHTML = '';
    danmakuOverlay.innerHTML = '';
  }

  const USER_COLORS = [
    '#60a5fa', // 파랑
    '#34d399', // 에메랄드
    '#fbbf24', // 노랑
    '#f472b6', // 핑크
    '#a78bfa', // 보라
    '#22d3ee', // 시안
    '#fb923c', // 주황
    '#f87171', // 빨강
    '#a3e635', // 라임
  ];

  function getUserColor(name) {
    const str = String(name || '익명');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return USER_COLORS[hash % USER_COLORS.length];
  }

  function spawnDanmaku(chat) {
    if (!danmakuEnabled || !danmakuOverlay || !chat?.text) return;
    const item = document.createElement('div');
    item.className = 'danmaku-item';
    item.textContent = chat.text;
    item.style.color = chat.color || getUserColor(chat.sender);

    // 영상 위 7개 레인에 번갈아 배치해 겹침 최소화
    const lanes = [8, 19, 30, 41, 52, 63, 74];
    const topPct = lanes[danmakuLaneIdx % lanes.length];
    danmakuLaneIdx++;
    item.style.top = `${topPct}%`;

    danmakuOverlay.appendChild(item);

    const containerWidth = danmakuOverlay.clientWidth || 640;
    const itemWidth = item.offsetWidth || 200;
    const totalDist = containerWidth + itemWidth + 40;
    item.style.animation = 'none';
    item.style.transform = 'translateX(0px)';

    const anim = item.animate(
      [
        { transform: 'translateX(0px)' },
        { transform: `translateX(-${totalDist}px)` },
      ],
      {
        duration: 7000,
        easing: 'linear',
        fill: 'forwards',
      }
    );
    anim.onfinish = () => item.remove();
  }

  function renderChatList(chats) {
    chatList.innerHTML = '';
    chats.forEach((c) => {
      const color = c.color || getUserColor(c.sender);
      const li = document.createElement('li');
      li.className = 'chat-msg';
      li.innerHTML = `<span class="sender" style="color:${color}">${escapeHtml(c.sender)}</span><span>${escapeHtml(c.text)}</span>`;
      chatList.appendChild(li);
    });
    chatList.scrollTop = chatList.scrollHeight;
    renderPipChatList(chats);
  }

  function renderPipChatList(chats) {
    if (!pipWindow || pipWindow.closed) return;
    const ul = pipWindow.document.getElementById('docPipChatList');
    if (!ul) return;
    ul.innerHTML = '';
    chats.forEach((c) => {
      const color = c.color || getUserColor(c.sender);
      const li = pipWindow.document.createElement('li');
      li.innerHTML = `<span class="sender" style="color:${color}">${escapeHtml(c.sender)}</span><span>${escapeHtml(c.text)}</span>`;
      ul.appendChild(li);
    });
    ul.scrollTop = ul.scrollHeight;
  }

  function getActivePlaylist(state) {
    return (
      state.playlists.find((p) => p.id === state.activePlaylistId) || state.playlists[0] || null
    );
  }

  function renderRoomState(state) {
    // 1. 플레이리스트 드롭다운
    playlistSelect.innerHTML = '';
    state.playlists.forEach((pl) => {
      const opt = document.createElement('option');
      opt.value = pl.id;
      opt.textContent = `${pl.name} (${pl.tracks.length}곡)`;
      if (pl.id === state.activePlaylistId) opt.selected = true;
      playlistSelect.appendChild(opt);
    });

    // 2. 트랙 목록
    const activePl = getActivePlaylist(state);
    const tracks = activePl?.tracks || [];
    trackCountLabel.textContent = `${tracks.length}곡`;
    trackList.innerHTML = '';

    tracks.forEach((track, idx) => {
      const isPlayingThis =
        state.playback.playlistId === activePl.id &&
        state.playback.trackIndex === idx &&
        state.playback.videoId === track.videoId;

      const li = document.createElement('li');
      li.className = `track-item ${isPlayingThis ? 'active' : ''}`;
      li.draggable = true;
      li.innerHTML = `
        <img class="track-thumb" src="${track.thumbnail}" alt="" />
        <div class="track-info">
          <div class="track-title">${isPlayingThis ? '▶ ' : ''}${escapeHtml(track.title)}</div>
          <div class="track-added-by">추가: ${escapeHtml(track.addedBy || '친구')}</div>
        </div>
        <div class="track-actions">
          <button class="btn-icon-sm move-up" title="위로 이동">▲</button>
          <button class="btn-icon-sm move-down" title="아래로 이동">▼</button>
          <button class="btn-icon-sm danger del-track" title="삭제">✕</button>
        </div>
      `;

      li.addEventListener('dragstart', () => {
        draggedTrackIndex = idx;
        li.classList.add('dragging');
      });
      li.addEventListener('dragend', () => {
        draggedTrackIndex = null;
        li.classList.remove('dragging');
      });
      li.addEventListener('dragover', (e) => {
        e.preventDefault();
        li.classList.add('drag-over');
      });
      li.addEventListener('dragleave', () => {
        li.classList.remove('drag-over');
      });
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        li.classList.remove('drag-over');
        if (draggedTrackIndex !== null && draggedTrackIndex !== idx) {
          window.SyncEngine.dispatchAction({
            type: 'MOVE_TRACK',
            playlistId: activePl.id,
            fromIndex: draggedTrackIndex,
            toIndex: idx,
          });
        }
      });

      li.addEventListener('click', (e) => {
        if (e.target.closest('.track-actions')) return;
        window.SyncEngine.dispatchAction({
          type: 'PLAY_TRACK',
          playlistId: activePl.id,
          trackIndex: idx,
        });
      });

      li.querySelector('.move-up').addEventListener('click', (e) => {
        e.stopPropagation();
        if (idx > 0) {
          window.SyncEngine.dispatchAction({
            type: 'MOVE_TRACK',
            playlistId: activePl.id,
            fromIndex: idx,
            toIndex: idx - 1,
          });
        }
      });

      li.querySelector('.move-down').addEventListener('click', (e) => {
        e.stopPropagation();
        if (idx < tracks.length - 1) {
          window.SyncEngine.dispatchAction({
            type: 'MOVE_TRACK',
            playlistId: activePl.id,
            fromIndex: idx,
            toIndex: idx + 1,
          });
        }
      });

      li.querySelector('.del-track').addEventListener('click', (e) => {
        e.stopPropagation();
        window.SyncEngine.dispatchAction({
          type: 'REMOVE_TRACK',
          playlistId: activePl.id,
          index: idx,
        });
      });

      trackList.appendChild(li);
    });

    // 3. 현재 재생 바 & 플레이스홀더
    const pb = state.playback;
    shuffleBtn.classList.toggle('active-toggle', Boolean(pb.shuffle));
    shuffleBtn.textContent = pb.shuffle ? '🔀 셔플 ON' : '🔀 셔플';
    if (pb.videoId) {
      playerPlaceholder.classList.add('hidden');
      const playingPl = state.playlists.find((p) => p.id === pb.playlistId);
      const currentTrack = playingPl?.tracks[pb.trackIndex];
      nowPlayingTitle.textContent = currentTrack ? currentTrack.title : `YouTube (${pb.videoId})`;
      nowPlayingMeta.textContent = `${pb.triggeredBy || '누군가'}님이 ${
        pb.state === 'playing' ? '재생 중' : '일시정지함'
      }`;
      syncStatusBadge.textContent = pb.state === 'playing' ? 'LIVE 동기화 중' : '일시정지';
      syncStatusBadge.className = `badge-live ${pb.state}`;
      playPauseBtn.textContent = pb.state === 'playing' ? '⏸ 일시정지' : '▶ 재생';
    } else {
      playerPlaceholder.classList.remove('hidden');
      nowPlayingTitle.textContent = '재생 중인 영상이 없습니다';
      nowPlayingMeta.textContent = '플레이리스트에서 곡을 선택해 주세요';
      syncStatusBadge.textContent = '대기 중';
      syncStatusBadge.className = 'badge-live';
      playPauseBtn.textContent = '▶ 재생';
    }

    // 4. 멤버 목록 (방장일 때 게스트에게 퇴장 버튼 표시)
    const amIHost = window.SyncEngine.getIsHost();
    memberCount.textContent = state.members.length;
    membersList.innerHTML = '';
    state.members.forEach((m) => {
      const mColor = m.color || getUserColor(m.name);
      const li = document.createElement('li');
      li.className = 'member-item';
      li.innerHTML = `
        <span style="display:flex;align-items:center;gap:6px;">
          <span style="width:9px;height:9px;border-radius:50%;background:${mColor};display:inline-block;"></span>
          <span>${escapeHtml(m.name)}</span>
        </span>
        <div style="display:flex;align-items:center;gap:6px;">
          ${m.isHost ? '<span class="host-tag">방장</span>' : ''}
          ${amIHost && !m.isHost ? '<button class="kick-btn" title="방에서 내보내기">퇴장</button>' : ''}
        </div>
      `;
      const kickBtn = li.querySelector('.kick-btn');
      if (kickBtn) {
        kickBtn.addEventListener('click', () => {
          if (confirm(`${m.name}님을 방에서 퇴장시킬까요?`)) {
            window.SyncEngine.dispatchAction({
              type: 'KICK_MEMBER',
              peerId: m.peerId,
            });
          }
        });
      }
      membersList.appendChild(li);
    });

    // 5. 채팅 목록 & PiP 미니바 제목/상태 동기화
    renderChatList(state.chats || []);
    syncPipContent(state);
  }

  function appendLog(text) {
    const li = document.createElement('li');
    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 5);
    li.innerHTML = `<span class="time">[${timeStr}]</span>${escapeHtml(text)}`;
    activityLog.prepend(li);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  init();
})();
