// PeerJS (WebRTC P2P) 기반 실시간 방 동기화 엔진
window.SyncEngine = (() => {
  const PEER_PREFIX = 'ytsync-party-';

  let peer = null;
  let isHost = false;
  let roomCode = '';
  let myName = '게스트';
  let myColor = '#60a5fa';
  let hostConn = null; // Guest -> Host 연결
  const guestConns = new Map(); // Host -> Guests (peerId -> DataConnection)

  let roomState = createInitialState();

  const callbacks = {
    onStateChange: () => {},
    onConnectionChange: () => {},
    onLog: () => {},
    onError: () => {},
    onChatMessage: () => {},
    onKicked: () => {},
  };

  function createInitialState() {
    return {
      playlists: [
        {
          id: 'pl-default',
          name: '함께 듣는 플리 1',
          tracks: [],
        },
      ],
      activePlaylistId: 'pl-default',
      playback: {
        playlistId: 'pl-default',
        trackIndex: -1,
        videoId: null,
        state: 'idle', // 'idle' | 'playing' | 'paused'
        currentTime: 0,
        shuffle: false,
        updatedAt: Date.now(),
        triggeredBy: '',
      },
      members: [],
      chats: [],
    };
  }

  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function getEstimatedCurrentTime(playback = roomState.playback) {
    if (!playback || !playback.videoId) return 0;
    if (playback.state === 'playing') {
      const elapsedSec = Math.max(0, (Date.now() - playback.updatedAt) / 1000);
      return (playback.currentTime || 0) + elapsedSec;
    }
    return playback.currentTime || 0;
  }

  function initCallbacks(cbs) {
    Object.assign(callbacks, cbs);
  }

  function createRoom(nickname, color) {
    return new Promise((resolve, reject) => {
      cleanup();
      isHost = true;
      myName = nickname || '방장';
      myColor = color || '#60a5fa';
      roomCode = generateRoomCode();
      roomState = createInitialState();

      peer = new Peer(PEER_PREFIX + roomCode, { debug: 1 });

      peer.on('open', (id) => {
        roomState.members = [{ peerId: id, name: myName, color: myColor, isHost: true }];
        callbacks.onConnectionChange('connected', roomCode);
        callbacks.onLog(`${myName}님이 방(${roomCode})을 만들었습니다.`);
        callbacks.onStateChange(roomState, { reason: 'INIT' });
        resolve(roomCode);
      });

      peer.on('connection', (conn) => {
        setupHostConnection(conn);
      });

      peer.on('error', (err) => {
        callbacks.onConnectionChange('error', roomCode);
        callbacks.onError(err.message || '방 생성 중 오류가 발생했습니다.');
        reject(err);
      });
    });
  }

  function joinRoom(code, nickname, color) {
    return new Promise((resolve, reject) => {
      cleanup();
      isHost = false;
      myName = nickname || '친구';
      myColor = color || '#60a5fa';
      roomCode = code.trim().toUpperCase();

      peer = new Peer(undefined, { debug: 1 });

      peer.on('open', (myPeerId) => {
        hostConn = peer.connect(PEER_PREFIX + roomCode, { reliable: true });

        const timeout = setTimeout(() => {
          reject(new Error('방에 연결할 수 없습니다. 방 코드가 맞는지, 방장이 접속 중인지 확인해주세요.'));
        }, 10000);

        hostConn.on('open', () => {
          clearTimeout(timeout);
          callbacks.onConnectionChange('connected', roomCode);
          hostConn.send({
            type: 'HELLO',
            peerId: myPeerId,
            name: myName,
            color: myColor,
          });
          resolve(roomCode);
        });

        hostConn.on('data', (msg) => {
          if (msg.type === 'SYNC_STATE') {
            roomState = msg.state;
            callbacks.onStateChange(roomState, {
              reason: msg.reason || 'SYNC',
              actor: msg.actor,
            });
            if (msg.logText) {
              callbacks.onLog(msg.logText);
            }
          } else if (msg.type === 'CHAT_MESSAGE') {
            if (!Array.isArray(roomState.chats)) roomState.chats = [];
            roomState.chats.push(msg.chat);
            if (roomState.chats.length > 100) roomState.chats.shift();
            callbacks.onChatMessage(msg.chat, roomState);
          } else if (msg.type === 'KICKED') {
            cleanup();
            callbacks.onKicked(msg.reason || '방장에 의해 퇴장되었습니다.');
          }
        });

        hostConn.on('close', () => {
          callbacks.onConnectionChange('error', roomCode);
          callbacks.onError('방장과의 연결이 끊어졌습니다.');
        });

        hostConn.on('error', (err) => {
          clearTimeout(timeout);
          callbacks.onConnectionChange('error', roomCode);
          reject(err);
        });
      });

      peer.on('error', (err) => {
        callbacks.onConnectionChange('error', roomCode);
        reject(new Error(err.message || '방 입장 중 오류가 발생했습니다.'));
      });
    });
  }

  function setupHostConnection(conn) {
    conn.on('data', (msg) => {
      if (msg.type === 'HELLO') {
        guestConns.set(conn.peer, conn);
        const exists = roomState.members.some((m) => m.peerId === conn.peer);
        if (!exists) {
          roomState.members.push({
            peerId: conn.peer,
            name: msg.name || '친구',
            color: msg.color || '#60a5fa',
            isHost: false,
          });
        }
        const logText = `${msg.name || '친구'}님이 방에 입장했습니다.`;
        callbacks.onLog(logText);
        broadcastState('MEMBER_JOIN', msg.name, logText);
      } else if (msg.type === 'ACTION') {
        applyActionAsHost(msg.action);
      }
    });

    conn.on('close', () => {
      const leaving = roomState.members.find((m) => m.peerId === conn.peer);
      guestConns.delete(conn.peer);
      roomState.members = roomState.members.filter((m) => m.peerId !== conn.peer);
      if (leaving) {
        const logText = `${leaving.name}님이 나갔습니다.`;
        callbacks.onLog(logText);
        broadcastState('MEMBER_LEAVE', leaving.name, logText);
      }
    });
  }

  function dispatchAction(action) {
    const enriched = {
      ...action,
      actor: action.actor || myName,
      actorColor: action.actorColor || myColor,
    };
    if (isHost) {
      applyActionAsHost(enriched);
    } else if (hostConn && hostConn.open) {
      hostConn.send({ type: 'ACTION', action: enriched });
    }
  }

  function applyActionAsHost(action) {
    let logText = '';
    const actor = action.actor || '누군가';

    switch (action.type) {
      case 'SEND_CHAT': {
        const text = (action.text || '').trim();
        if (!text) return;
        const chat = {
          id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          sender: actor,
          color: action.actorColor || myColor,
          text,
          time: Date.now(),
        };
        if (!Array.isArray(roomState.chats)) roomState.chats = [];
        roomState.chats.push(chat);
        if (roomState.chats.length > 100) roomState.chats.shift();

        callbacks.onChatMessage(chat, roomState);
        for (const conn of guestConns.values()) {
          if (conn.open) {
            conn.send({ type: 'CHAT_MESSAGE', chat });
          }
        }
        return;
      }

      case 'KICK_MEMBER': {
        if (!isHost) return;
        const target = roomState.members.find((m) => m.peerId === action.peerId && !m.isHost);
        if (!target) return;

        const targetConn = guestConns.get(action.peerId);
        if (targetConn) {
          try {
            if (targetConn.open) {
              targetConn.send({ type: 'KICKED', reason: '방장에 의해 방에서 퇴장되었습니다.' });
            }
          } catch {}
          setTimeout(() => {
            try { targetConn.close(); } catch {}
          }, 120);
          guestConns.delete(action.peerId);
        }

        roomState.members = roomState.members.filter((m) => m.peerId !== action.peerId);
        logText = `🚫 ${target.name}님이 방장에 의해 퇴장되었습니다.`;
        break;
      }

      case 'CREATE_PLAYLIST': {
        const id = 'pl-' + Date.now().toString(36);
        roomState.playlists.push({
          id,
          name: action.name,
          tracks: [],
        });
        roomState.activePlaylistId = id;
        logText = `${actor}님이 새 플리 "${action.name}"을(를) 만들었습니다.`;
        break;
      }

      case 'IMPORT_PLAYLIST': {
        const id = 'pl-' + Date.now().toString(36);
        roomState.playlists.push({
          id,
          name: action.name,
          tracks: action.tracks || [],
        });
        roomState.activePlaylistId = id;
        logText = `${actor}님이 "${action.name}" (${action.tracks?.length || 0}곡)을(를) 불러왔습니다.`;
        break;
      }

      case 'DELETE_PLAYLIST': {
        if (roomState.playlists.length <= 1) return;
        const target = roomState.playlists.find((p) => p.id === action.playlistId);
        roomState.playlists = roomState.playlists.filter((p) => p.id !== action.playlistId);
        if (roomState.activePlaylistId === action.playlistId) {
          roomState.activePlaylistId = roomState.playlists[0].id;
        }
        if (roomState.playback.playlistId === action.playlistId) {
          roomState.playback = {
            playlistId: roomState.activePlaylistId,
            trackIndex: -1,
            videoId: null,
            isLive: false,
            state: 'idle',
            currentTime: 0,
            shuffle: Boolean(roomState.playback.shuffle),
            updatedAt: Date.now(),
            triggeredBy: actor,
          };
        }
        logText = `${actor}님이 플리 "${target?.name || ''}"을(를) 삭제했습니다.`;
        break;
      }

      case 'SELECT_PLAYLIST': {
        if (roomState.playlists.some((p) => p.id === action.playlistId)) {
          roomState.activePlaylistId = action.playlistId;
        }
        break;
      }

      case 'ADD_TRACKS': {
        const pl = roomState.playlists.find((p) => p.id === action.playlistId);
        if (!pl) return;
        const newTracks = (action.tracks || []).map((t) => ({
          ...t,
          addedBy: t.addedBy || actor,
        }));
        pl.tracks.push(...newTracks);
        if (newTracks.length === 1) {
          logText = `${actor}님이 "${newTracks[0].title}"을(를) 추가했습니다.`;
        } else if (newTracks.length > 1) {
          logText = `${actor}님이 ${newTracks.length}곡을 추가했습니다.`;
        }
        break;
      }

      case 'REMOVE_TRACK': {
        const pl = roomState.playlists.find((p) => p.id === action.playlistId);
        if (!pl || action.index < 0 || action.index >= pl.tracks.length) return;
        const [removed] = pl.tracks.splice(action.index, 1);
        if (roomState.playback.playlistId === pl.id) {
          if (
            roomState.playback.trackIndex === action.index ||
            (roomState.playback.trackIndex === -1 && roomState.playback.videoId === removed.videoId)
          ) {
            roomState.playback = {
              playlistId: pl.id,
              trackIndex: -1,
              videoId: null,
              isLive: false,
              state: 'idle',
              currentTime: 0,
              shuffle: Boolean(roomState.playback.shuffle),
              updatedAt: Date.now(),
              triggeredBy: actor,
            };
          } else if (roomState.playback.trackIndex > action.index) {
            roomState.playback.trackIndex -= 1;
          }
        }
        logText = `${actor}님이 "${removed.title}"을(를) 삭제했습니다.`;
        break;
      }

      case 'MOVE_TRACK': {
        const pl = roomState.playlists.find((p) => p.id === action.playlistId);
        const from = action.fromIndex;
        const to = action.toIndex;
        if (!pl || from < 0 || from >= pl.tracks.length || to < 0 || to >= pl.tracks.length || from === to) {
          return;
        }
        const [moved] = pl.tracks.splice(from, 1);
        pl.tracks.splice(to, 0, moved);

        if (roomState.playback.playlistId === pl.id) {
          const cur = roomState.playback.trackIndex;
          if (cur === from) {
            roomState.playback.trackIndex = to;
          } else if (from < cur && to >= cur) {
            roomState.playback.trackIndex = cur - 1;
          } else if (from > cur && to <= cur) {
            roomState.playback.trackIndex = cur + 1;
          }
        }
        logText = `↕ ${actor}님이 "${moved.title}" 순서를 변경했습니다.`;
        break;
      }

      case 'TOGGLE_SHUFFLE': {
        roomState.playback.shuffle = !roomState.playback.shuffle;
        logText = `🔀 ${actor}님이 셔플을 ${roomState.playback.shuffle ? '켰습니다' : '껐습니다'}.`;
        break;
      }

      case 'PLAY_TRACK': {
        const pl = roomState.playlists.find((p) => p.id === action.playlistId);
        const track = pl?.tracks[action.trackIndex];
        if (!track) return;
        roomState.activePlaylistId = pl.id;
        roomState.playback = {
          playlistId: pl.id,
          trackIndex: action.trackIndex,
          videoId: track.videoId,
          isLive: Boolean(track.isLive),
          state: 'playing',
          currentTime: 0,
          shuffle: Boolean(roomState.playback.shuffle),
          updatedAt: Date.now(),
          triggeredBy: actor,
        };
        logText = `▶ ${actor}님이 "${track.title}" 재생을 시작했습니다.`;
        break;
      }

      case 'SET_PLAYBACK': {
        if (!roomState.playback.videoId) return;
        roomState.playback = {
          ...roomState.playback,
          state: action.state,
          currentTime: typeof action.currentTime === 'number' ? action.currentTime : getEstimatedCurrentTime(),
          updatedAt: Date.now(),
          triggeredBy: actor,
        };
        logText = action.state === 'playing'
          ? `▶ ${actor}님이 재생했습니다.`
          : `⏸ ${actor}님이 일시정지했습니다.`;
        break;
      }

      case 'SEEK': {
        if (!roomState.playback.videoId) return;
        roomState.playback = {
          ...roomState.playback,
          currentTime: action.currentTime,
          state: action.state || roomState.playback.state,
          updatedAt: Date.now(),
          triggeredBy: actor,
        };
        break;
      }

      case 'NEXT_TRACK':
      case 'PREV_TRACK': {
        const pl = roomState.playlists.find((p) => p.id === roomState.playback.playlistId)
          || roomState.playlists.find((p) => p.id === roomState.activePlaylistId);
        if (!pl || pl.tracks.length === 0) return;

        let nextIdx;
        if (roomState.playback.shuffle && pl.tracks.length > 1) {
          do {
            nextIdx = Math.floor(Math.random() * pl.tracks.length);
          } while (nextIdx === roomState.playback.trackIndex);
        } else {
          const delta = action.type === 'NEXT_TRACK' ? 1 : -1;
          nextIdx = roomState.playback.trackIndex + delta;
          if (nextIdx >= pl.tracks.length) nextIdx = 0;
          if (nextIdx < 0) nextIdx = pl.tracks.length - 1;
        }

        const track = pl.tracks[nextIdx];
        roomState.playback = {
          ...roomState.playback,
          playlistId: pl.id,
          trackIndex: nextIdx,
          videoId: track.videoId,
          isLive: Boolean(track.isLive),
          state: 'playing',
          currentTime: 0,
          updatedAt: Date.now(),
          triggeredBy: actor,
        };
        logText = `${roomState.playback.shuffle ? '🔀' : '⏭'} ${actor}님이 "${track.title}"(으)로 넘겼습니다.`;
        break;
      }

      default:
        return;
    }

    if (logText) callbacks.onLog(logText);
    broadcastState(action.type, actor, logText);
  }

  function broadcastState(reason, actor, logText = '') {
    // 방장 본인 UI 먼저 갱신
    callbacks.onStateChange(roomState, { reason, actor });

    // 연결된 모든 친구들에게 동기화 상태 전송
    const payload = {
      type: 'SYNC_STATE',
      state: roomState,
      reason,
      actor,
      logText,
    };

    for (const conn of guestConns.values()) {
      if (conn.open) {
        conn.send(payload);
      }
    }
  }

  function getState() {
    return roomState;
  }

  function getRoomCode() {
    return roomCode;
  }

  function getIsHost() {
    return isHost;
  }

  function cleanup() {
    guestConns.clear();
    if (hostConn) {
      try { hostConn.close(); } catch {}
      hostConn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    roomCode = '';
    isHost = false;
  }

  return {
    initCallbacks,
    createRoom,
    joinRoom,
    dispatchAction,
    getState,
    getRoomCode,
    getIsHost,
    getEstimatedCurrentTime,
    cleanup,
  };
})();
