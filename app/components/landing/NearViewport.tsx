"use client";

import React, { useEffect, useRef, useState } from "react";

// Keep the section and anchor in the document while its heavy content waits.
export function NearViewport({ children, className }: React.PropsWithChildren<{ className: string }>) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) {
      const frame = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setReady(true);
      }
    }, { rootMargin: "600px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={container} className={className}>{ready && children}</div>;
}
