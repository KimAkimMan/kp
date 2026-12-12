import React from "react";
import "./PublicLanding.css";

export function PublicLandingContainer({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`public-landing-container ${className}`}>
      {children}
    </div>
  );
}
