"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { photoUrl, videoUrl } from "@/lib/media/url";

/**
 * The hero's video, on computers only (1024 px and wider) and only for people who have not asked
 * their device for less motion: everyone else keeps the photo underneath, and never downloads the
 * file. Silent, looping, decorative (the photo's description says what it shows), with a pause
 * button, since anything that moves by itself for more than five seconds must be stoppable.
 */
export function HeroVideo({ video, posterKey }: { video: { key: string }; posterKey: string }) {
  const [show, setShow] = useState(false);
  const [paused, setPaused] = useState(false);
  const el = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    const update = () => setShow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!show) return null;

  const toggle = () => {
    const v = el.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };

  return (
    <div className="absolute inset-0">
      <video
        ref={el}
        autoPlay
        muted
        loop
        playsInline
        poster={photoUrl(posterKey, 1600)}
        aria-hidden
        tabIndex={-1}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        className="h-full w-full animate-fade-in object-cover"
      >
        <source src={videoUrl(video.key)} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={toggle}
        aria-label={paused ? "Play the video" : "Pause the video"}
        className="absolute bottom-5 right-5 flex h-11 w-11 items-center justify-center rounded-full bg-paper/85 text-ink transition-colors hover:bg-paper"
      >
        {paused ? <Play className="h-4 w-4" aria-hidden strokeWidth={1.5} /> : <Pause className="h-4 w-4" aria-hidden strokeWidth={1.5} />}
      </button>
    </div>
  );
}
