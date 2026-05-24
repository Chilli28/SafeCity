import { useEffect, useRef, useState } from "react";
import { SESSION_TOKEN, WS_BASE_URL } from "../config";

function getBackoffDelay(attempt) {
  return Math.min(1000 * 2 ** attempt, 30000);
}

export function useWebSocket(onEvent) {
  const socketRef = useRef(null);
  const onEventRef = useRef(onEvent);
  const reconnectRef = useRef(0);
  const timerRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [lastMessage, setLastMessage] = useState(null);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let cancelled = false;

    const connect = () => {
      if (cancelled) {
        return;
      }

      const socket = new WebSocket(`${WS_BASE_URL}/ws?sessionToken=${encodeURIComponent(SESSION_TOKEN)}`);
      socketRef.current = socket;

      socket.onopen = () => {
        reconnectRef.current = 0;
        setConnected(true);
      };

      socket.onclose = () => {
        setConnected(false);
        if (cancelled) {
          return;
        }

        const delay = getBackoffDelay(reconnectRef.current);
        reconnectRef.current += 1;
        timerRef.current = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket.close();
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          setLastMessage(payload);
          if (typeof onEventRef.current === "function") {
            onEventRef.current(payload);
          }
        } catch (error) {
          setLastMessage({ type: "error", message: "Invalid WebSocket message" });
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, []);

  const send = (payload) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(payload));
    }
  };

  return { connected, lastMessage, send };
}
