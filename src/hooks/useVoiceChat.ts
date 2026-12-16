import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '../lib/serverUrl';
import type { GamePhase, SanitizedPlayerSummary } from '../shared/types';

interface UseVoiceChatOptions {
  ws: WebSocket | null;
  roomId: string | null;
  viewerId: string;
  phase: GamePhase | null;
  players: SanitizedPlayerSummary[];
  canSpeak: boolean;
  canHear: boolean;
  wolfOnlyNightVoice: boolean;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

export function useVoiceChat({
  ws,
  roomId,
  viewerId,
  phase,
  players,
  canSpeak,
  canHear,
  wolfOnlyNightVoice,
}: UseVoiceChatOptions) {
  const [micOpened, setMicOpened] = useState(false);
  const [userMuted, setUserMuted] = useState(true);
  const [micError, setMicError] = useState<string | null>(null);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);
  const [speakingMap, setSpeakingMap] = useState<Record<string, boolean>>({});
  const [locallyMutedIds, setLocallyMutedIds] = useState<Record<string, boolean>>({});

  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const iceRestartTimersRef = useRef<Map<string, number>>(new Map());
  const readySentForRoomRef = useRef<string | null>(null);
  const lastSentSpeakingRef = useRef<boolean>(false);
  const locallyMutedRef = useRef<Record<string, boolean>>({});
  locallyMutedRef.current = locallyMutedIds;

  const canHearRef = useRef(canHear);
  canHearRef.current = canHear;
  const canSpeakRef = useRef(canSpeak);
  canSpeakRef.current = canSpeak;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const wolfNightRef = useRef(wolfOnlyNightVoice);
  wolfNightRef.current = wolfOnlyNightVoice;
  const playersRef = useRef(players);
  playersRef.current = players;

  const isTargetAllowedToHearMyNightVoice = useCallback((peerId: string): boolean => {
    if (phaseRef.current !== 'night') return true;
    if (!wolfNightRef.current) return false;
    const peer = playersRef.current.find((p) => p.id === peerId);
    return Boolean(peer && peer.isAlive && peer.visibleFaction === 'wolves');
  }, []);

  const cleanupPeer = useCallback((peerId: string) => {
    const restartTimer = iceRestartTimersRef.current.get(peerId);
    if (restartTimer !== undefined) {
      window.clearTimeout(restartTimer);
      iceRestartTimersRef.current.delete(peerId);
    }
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onnegotiationneeded = null;
      pc.oniceconnectionstatechange = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(peerId);
    }
    audioSendersRef.current.delete(peerId);
    makingOfferRef.current.delete(peerId);
    pendingIceRef.current.delete(peerId);
    const audio = remoteAudiosRef.current.get(peerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      remoteAudiosRef.current.delete(peerId);
    }
  }, []);

  const cleanupAllPeers = useCallback(() => {
    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    setSpeakingMap((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    setLocallyMutedIds((prev) => (Object.keys(prev).length === 0 ? prev : {}));
  }, [cleanupPeer]);

  const stopMicrophone = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    for (const sender of audioSendersRef.current.values()) {
      sender.replaceTrack(null).catch(() => {});
    }
    setMicOpened((v) => (v ? false : v));
    setUserMuted((v) => (v ? v : true));
    setIsLocalSpeaking((v) => (v ? false : v));
  }, []);

  // Fetch ICE / optional TURN config once
  useEffect(() => {
    let active = true;
    fetch(`${getApiBaseUrl()}/api/ice-config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { iceServers?: RTCIceServer[] } | null) => {
        if (active && data?.iceServers && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const unlockRemoteAudio = useCallback(() => {
    let anyBlocked = false;
    for (const audio of remoteAudiosRef.current.values()) {
      audio.muted = !canHearRef.current;
      audio.play().catch(() => {
        anyBlocked = true;
      });
    }
    if (!anyBlocked) setAudioPlaybackBlocked(false);
  }, []);

  // Auto-unlock audio on any user interaction in the page
  useEffect(() => {
    if (!audioPlaybackBlocked) return;
    const handler = () => unlockRemoteAudio();
    window.addEventListener('pointerdown', handler, { once: true });
    return () => window.removeEventListener('pointerdown', handler);
  }, [audioPlaybackBlocked, unlockRemoteAudio]);

  const sendSignal = useCallback(
    (toPlayerId: string, signal: Record<string, unknown>) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'voice:signal', toPlayerId, signal }));
      }
    },
    [ws],
  );

  const createPeerConnection = useCallback(
    (peerId: string) => {
      const existing = peersRef.current.get(peerId);
      if (existing && existing.connectionState !== 'closed') return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      peersRef.current.set(peerId, pc);

      const stream = localStreamRef.current;
      const micTrack = stream?.getAudioTracks()[0] ?? null;
      const sendTrack =
        micTrack && isTargetAllowedToHearMyNightVoice(peerId) ? micTrack : null;

      const transceiver = pc.addTransceiver('audio', {
        direction: sendTrack ? 'sendrecv' : 'recvonly',
        streams: sendTrack && stream ? [stream] : [],
      });
      if (sendTrack) {
        transceiver.sender.replaceTrack(sendTrack).catch(() => {});
      }
      audioSendersRef.current.set(peerId, transceiver.sender);

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal(peerId, { kind: 'ice', candidate: ev.candidate });
        }
      };

      pc.ontrack = (ev) => {
        let audio = remoteAudiosRef.current.get(peerId);
        if (!audio) {
          audio = new Audio();
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          remoteAudiosRef.current.set(peerId, audio);
        }
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        audio.srcObject = remoteStream;
        audio.muted = !canHearRef.current || Boolean(locallyMutedRef.current[peerId]);
        audio.play().catch(() => {
          setAudioPlaybackBlocked(true);
        });
      };

      pc.onnegotiationneeded = async () => {
        try {
          makingOfferRef.current.set(peerId, true);
          await pc.setLocalDescription();
          if (pc.localDescription) {
            sendSignal(peerId, { kind: 'offer', sdp: pc.localDescription });
          }
        } catch {
          // Ignore transient negotiation race
        } finally {
          makingOfferRef.current.set(peerId, false);
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          const timer = iceRestartTimersRef.current.get(peerId);
          if (timer !== undefined) {
            window.clearTimeout(timer);
            iceRestartTimersRef.current.delete(peerId);
          }
          return;
        }
        if ((state === 'disconnected' || state === 'failed') && viewerId < peerId) {
          if (iceRestartTimersRef.current.has(peerId)) return;
          const delay = state === 'failed' ? 250 : 1800;
          const timer = window.setTimeout(() => {
            iceRestartTimersRef.current.delete(peerId);
            const activePc = peersRef.current.get(peerId);
            if (!activePc || activePc.connectionState === 'closed') return;
            if (
              activePc.iceConnectionState === 'disconnected' ||
              activePc.iceConnectionState === 'failed'
            ) {
              activePc
                .createOffer({ iceRestart: true })
                .then(async (offer) => {
                  await activePc.setLocalDescription(offer);
                  if (activePc.localDescription) {
                    sendSignal(peerId, { kind: 'offer', sdp: activePc.localDescription });
                  }
                })
                .catch(() => {});
            }
          }, delay);
          iceRestartTimersRef.current.set(peerId, timer);
        }
      };

      return pc;
    },
    [isTargetAllowedToHearMyNightVoice, sendSignal, viewerId],
  );

  const initiateOfferToPeer = useCallback(
    async (peerId: string, iceRestart = false) => {
      const pc = createPeerConnection(peerId);
      if (pc.signalingState !== 'stable') return;
      try {
        makingOfferRef.current.set(peerId, true);
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        await pc.setLocalDescription(offer);
        sendSignal(peerId, { kind: 'offer', sdp: pc.localDescription });
      } catch {
        // Ignore transient offer error
      } finally {
        makingOfferRef.current.set(peerId, false);
      }
    },
    [createPeerConnection, sendSignal],
  );

  // Room voice lifecycle: announce readiness on enter, clean up on room exit
  useEffect(() => {
    if (!roomId || !ws || ws.readyState !== WebSocket.OPEN) {
      cleanupAllPeers();
      stopMicrophone();
      readySentForRoomRef.current = null;
      return;
    }

    if (readySentForRoomRef.current !== roomId) {
      readySentForRoomRef.current = roomId;
      ws.send(JSON.stringify({ type: 'voice:ready' }));
    }
  }, [roomId, ws, cleanupAllPeers, stopMicrophone]);

  // Peer mesh synchronization while inside an active room
  useEffect(() => {
    if (!roomId || !ws || ws.readyState !== WebSocket.OPEN) {
      return;
    }

    const connectedIds = new Set(
      players.filter((p) => p.id !== viewerId && p.isConnected).map((p) => p.id),
    );

    // Tear down disconnected peers
    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!connectedIds.has(existingId)) {
        cleanupPeer(existingId);
      }
    }

    // Connect lexicographically greater peers automatically for immediate audio listening
    for (const peerId of connectedIds) {
      if (!peersRef.current.has(peerId) && viewerId < peerId) {
        void initiateOfferToPeer(peerId);
      }
    }
  }, [roomId, ws, viewerId, players, cleanupPeer, initiateOfferToPeer]);

  // Dynamically enforce listening & speaking permissions, including wolf-only night channel isolation
  useEffect(() => {
    const stream = localStreamRef.current;
    const micTrack = stream?.getAudioTracks()[0] ?? null;
    const effectivelyUnmuted = Boolean(micOpened && !userMuted && canSpeak && micTrack);

    if (micTrack) {
      micTrack.enabled = effectivelyUnmuted;
    }

    for (const [peerId, sender] of audioSendersRef.current.entries()) {
      const targetAllowed = isTargetAllowedToHearMyNightVoice(peerId);
      const trackForPeer = effectivelyUnmuted && targetAllowed ? micTrack : null;
      sender.replaceTrack(trackForPeer).catch(() => {});
    }

    for (const [peerId, audio] of remoteAudiosRef.current.entries()) {
      const canHearThisPeer =
        canHear &&
        (phase !== 'night' || isTargetAllowedToHearMyNightVoice(peerId));
      audio.muted = !canHearThisPeer || Boolean(locallyMutedIds[peerId]);
    }
  }, [canSpeak, canHear, userMuted, micOpened, phase, wolfOnlyNightVoice, players, locallyMutedIds, isTargetAllowedToHearMyNightVoice]);

  // Sync mute status to server
  useEffect(() => {
    if (!roomId || !ws || ws.readyState !== WebSocket.OPEN) return;
    const isMuted = !micOpened || userMuted || !canSpeak;
    ws.send(JSON.stringify({ type: 'voice:mute_toggle', muted: isMuted }));
  }, [roomId, ws, micOpened, userMuted, canSpeak]);

  // Local microphone volume analyzer to drive live green speaking indicator
  useEffect(() => {
    const stream = localStreamRef.current;
    const active = Boolean(roomId && micOpened && !userMuted && canSpeak && stream);
    if (!active || !stream) {
      setIsLocalSpeaking(false);
      if (lastSentSpeakingRef.current && ws && ws.readyState === WebSocket.OPEN) {
        lastSentSpeakingRef.current = false;
        ws.send(JSON.stringify({ type: 'voice:speaking', speaking: false }));
      }
      return;
    }

    let audioCtx: AudioContext | null = null;
    let timerId: number | null = null;
    let holdUntil = 0;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      timerId = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const now = Date.now();
        if (avg > 12) {
          holdUntil = now + 480;
        }
        const speakingNow = now < holdUntil;
        setIsLocalSpeaking(speakingNow);
        if (speakingNow !== lastSentSpeakingRef.current && ws && ws.readyState === WebSocket.OPEN) {
          lastSentSpeakingRef.current = speakingNow;
          ws.send(JSON.stringify({ type: 'voice:speaking', speaking: speakingNow }));
        }
      }, 130);
    } catch {
      // AudioContext unavailable in restricted browser context
    }

    return () => {
      if (timerId !== null) window.clearInterval(timerId);
      if (audioCtx) audioCtx.close().catch(() => {});
      setIsLocalSpeaking(false);
      if (lastSentSpeakingRef.current && ws && ws.readyState === WebSocket.OPEN) {
        lastSentSpeakingRef.current = false;
        ws.send(JSON.stringify({ type: 'voice:speaking', speaking: false }));
      }
    };
  }, [roomId, micOpened, userMuted, canSpeak, ws]);

  const openMicrophone = useCallback(async () => {
    setMicError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('المتصفح لا يدعم الوصول إلى الميكروفون في هذا السياق.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const micTrack = stream.getAudioTracks()[0];
      if (micTrack) {
        micTrack.enabled = canSpeakRef.current;
      }
      localStreamRef.current = stream;
      setMicOpened(true);
      setUserMuted(false);

      // Attach mic track to all existing peer connections & renegotiate sendrecv
      for (const [peerId, pc] of peersRef.current.entries()) {
        const transceivers = pc.getTransceivers();
        const audioTransceiver = transceivers.find(
          (t) => t.receiver.track?.kind === 'audio' || audioSendersRef.current.get(peerId) === t.sender,
        );
        const allowSend = micTrack && isTargetAllowedToHearMyNightVoice(peerId);
        if (audioTransceiver) {
          audioTransceiver.direction = 'sendrecv';
          await audioTransceiver.sender.replaceTrack(allowSend ? micTrack : null);
        } else if (micTrack) {
          const sender = pc.addTrack(micTrack, stream);
          audioSendersRef.current.set(peerId, sender);
        }
        await initiateOfferToPeer(peerId);
      }
    } catch {
      setMicError('يرجى السماح بالوصول إلى الميكروفون للتحدث في الغرفة.');
    }
  }, [initiateOfferToPeer, isTargetAllowedToHearMyNightVoice]);

  const toggleMicrophone = useCallback(async () => {
    if (!micOpened) {
      await openMicrophone();
    } else {
      setUserMuted((prev) => !prev);
    }
  }, [micOpened, openMicrophone]);

  const handlePeerReady = useCallback(
    (peerId: string) => {
      if (!peerId || peerId === viewerId) return;
      if (viewerId < peerId) {
        void initiateOfferToPeer(peerId);
      }
    },
    [viewerId, initiateOfferToPeer],
  );

  const handleSpeakingSync = useCallback((targetPlayerId: string, speaking: boolean) => {
    setSpeakingMap((prev) => {
      if (Boolean(prev[targetPlayerId]) === speaking) return prev;
      return { ...prev, [targetPlayerId]: speaking };
    });
  }, []);

  const handleIncomingSignal = useCallback(
    async (fromPlayerId: string, signal: Record<string, unknown>) => {
      if (!roomId) return;
      try {
        const pc = createPeerConnection(fromPlayerId);
        const polite = viewerId > fromPlayerId;

        if (signal.kind === 'offer' && signal.sdp) {
          const offerCollision =
            makingOfferRef.current.get(fromPlayerId) || pc.signalingState !== 'stable';
          if (offerCollision && !polite) {
            return;
          }
          if (offerCollision && polite) {
            await pc.setLocalDescription({ type: 'rollback' });
          }

          await pc.setRemoteDescription(
            new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit),
          );

          // Flush queued ICE candidates
          const queued = pendingIceRef.current.get(fromPlayerId) ?? [];
          pendingIceRef.current.delete(fromPlayerId);
          for (const cand of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }

          // Upgrade transceiver to sendrecv if local mic is already opened
          const micTrack = localStreamRef.current?.getAudioTracks()[0] ?? null;
          if (micTrack) {
            const t = pc.getTransceivers()[0];
            if (t) {
              t.direction = 'sendrecv';
              const allowSend =
                !userMuted && canSpeakRef.current && isTargetAllowedToHearMyNightVoice(fromPlayerId);
              await t.sender.replaceTrack(allowSend ? micTrack : null);
            }
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(fromPlayerId, { kind: 'answer', sdp: pc.localDescription });
        } else if (signal.kind === 'answer' && signal.sdp) {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(
              new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit),
            );
            const queued = pendingIceRef.current.get(fromPlayerId) ?? [];
            pendingIceRef.current.delete(fromPlayerId);
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
          }
        } else if (signal.kind === 'ice' && signal.candidate) {
          const cand = signal.candidate as RTCIceCandidateInit;
          if (!pc.remoteDescription) {
            const list = pendingIceRef.current.get(fromPlayerId) ?? [];
            list.push(cand);
            pendingIceRef.current.set(fromPlayerId, list);
          } else {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          }
        }
      } catch {
        // Ignore transient WebRTC negotiation race
      }
    },
    [
      roomId,
      viewerId,
      createPeerConnection,
      userMuted,
      isTargetAllowedToHearMyNightVoice,
      sendSignal,
    ],
  );

  useEffect(() => {
    return () => {
      cleanupAllPeers();
      stopMicrophone();
    };
  }, [cleanupAllPeers, stopMicrophone]);

  const isPlayerSpeaking = useCallback(
    (p: SanitizedPlayerSummary): boolean => {
      if (p.id === viewerId) return isLocalSpeaking;
      if (p.id in speakingMap) return Boolean(speakingMap[p.id]);
      return Boolean(p.isSpeaking);
    },
    [viewerId, isLocalSpeaking, speakingMap],
  );

  const toggleLocalMutePeer = useCallback((peerId: string) => {
    setLocallyMutedIds((prev) => {
      const nextVal = !prev[peerId];
      const next = { ...prev, [peerId]: nextVal };
      const audio = remoteAudiosRef.current.get(peerId);
      if (audio) {
        audio.muted = !canHearRef.current || nextVal;
      }
      return next;
    });
  }, []);

  return {
    micOpened,
    userMuted,
    micError,
    audioPlaybackBlocked,
    isLocalSpeaking,
    locallyMutedIds,
    isPlayerSpeaking,
    openMicrophone,
    toggleMicrophone,
    toggleLocalMutePeer,
    stopMicrophone,
    unlockRemoteAudio,
    handlePeerReady,
    handleSpeakingSync,
    handleIncomingSignal,
  };
}
