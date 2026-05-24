import { useCallback, useEffect, useRef, useState } from "react";

const FALLBACK_LOCATION = { lat: 17.385, lng: 78.4867 };

const STATUS = {
  unsupported: "unsupported",
  prompt: "prompt",
  pending: "pending",
  granted: "granted",
  denied: "denied",
  error: "error"
};

function geoErrorToStatus(error) {
  if (!error) {
    return STATUS.error;
  }
  if (error.code === 1) {
    return STATUS.denied;
  }
  return STATUS.error;
}

function geoErrorToMessage(error) {
  if (!error) {
    return "Unable to read your location.";
  }
  switch (error.code) {
    case 1:
      return "Location permission was denied. Reports will use the Hyderabad city center until you enable it.";
    case 2:
      return "Your device could not determine its position. Move to an open area and try again.";
    case 3:
      return "Locating your device timed out. Try again from outdoors or a window.";
    default:
      return error.message || "Unable to read your location.";
  }
}

/**
 * Tracks the current device position with explicit permission state.
 * Falls back to FALLBACK_LOCATION but always exposes whether it is the live device fix or not.
 */
export function useGeolocation() {
  const [location, setLocation] = useState(FALLBACK_LOCATION);
  const [accuracy, setAccuracy] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [status, setStatus] = useState(typeof navigator !== "undefined" && "geolocation" in navigator ? STATUS.prompt : STATUS.unsupported);
  const [error, setError] = useState(null);
  const watchIdRef = useRef(null);

  const supported = typeof navigator !== "undefined" && "geolocation" in navigator;

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && supported) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, [supported]);

  const handleSuccess = useCallback((position) => {
    setLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
    setAccuracy(position.coords.accuracy || null);
    setUpdatedAt(Date.now());
    setStatus(STATUS.granted);
    setError(null);
  }, []);

  const startWatch = useCallback(() => {
    if (!supported) {
      return;
    }
    stopWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(
      handleSuccess,
      (watchError) => {
        setError(geoErrorToMessage(watchError));
        setStatus(geoErrorToStatus(watchError));
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );
  }, [handleSuccess, stopWatch, supported]);

  const requestPermission = useCallback(() => {
    if (!supported) {
      setStatus(STATUS.unsupported);
      setError("This browser does not support geolocation.");
      return;
    }
    setStatus(STATUS.pending);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        handleSuccess(position);
        startWatch();
      },
      (initialError) => {
        setError(geoErrorToMessage(initialError));
        setStatus(geoErrorToStatus(initialError));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [handleSuccess, startWatch, supported]);

  useEffect(() => {
    if (!supported) {
      return undefined;
    }

    if (typeof navigator.permissions?.query === "function") {
      let cancelled = false;
      navigator.permissions
        .query({ name: "geolocation" })
        .then((permission) => {
          if (cancelled) {
            return;
          }
          if (permission.state === "granted") {
            requestPermission();
          } else if (permission.state === "denied") {
            setStatus(STATUS.denied);
            setError("Location permission was denied. Reports will use the Hyderabad city center until you enable it.");
          } else {
            setStatus(STATUS.prompt);
          }
          permission.onchange = () => {
            if (permission.state === "granted") {
              requestPermission();
            } else if (permission.state === "denied") {
              stopWatch();
              setStatus(STATUS.denied);
              setError("Location permission was denied.");
            } else {
              setStatus(STATUS.prompt);
            }
          };
        })
        .catch(() => {
          // Some browsers do not implement permissions.query for geolocation.
          setStatus(STATUS.prompt);
        });

      return () => {
        cancelled = true;
        stopWatch();
      };
    }

    return () => stopWatch();
  }, [supported, requestPermission, stopWatch]);

  return {
    location,
    accuracy,
    updatedAt,
    status,
    error,
    isLive: status === STATUS.granted,
    supported,
    requestPermission
  };
}

export const GEOLOCATION_STATUS = STATUS;
export const GEOLOCATION_FALLBACK = FALLBACK_LOCATION;
