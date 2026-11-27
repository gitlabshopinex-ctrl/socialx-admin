"use client";

/** Consistent 1.6px-stroke icon set used across the whole console. */
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 16, children, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconDashboard = (p: IconProps) => (
  <Base {...p}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></Base>
);
export const IconUsers = (p: IconProps) => (
  <Base {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0" /><path d="M16 5.5a3 3 0 0 1 0 5.6" /><path d="M18 14.4A5.6 5.6 0 0 1 21 20" /></Base>
);
export const IconBadgeCheck = (p: IconProps) => (
  <Base {...p}><path d="M12 3l2.2 1.6 2.7-.2 1 2.5 2.2 1.5-.8 2.6.8 2.6-2.2 1.5-1 2.5-2.7-.2L12 21l-2.2-1.6-2.7.2-1-2.5L3.9 15l.8-2.6-.8-2.6 2.2-1.5 1-2.5 2.7.2z" /><path d="M9 12l2 2 4-4" /></Base>
);
export const IconPost = (p: IconProps) => (
  <Base {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h10M7 13h7M7 17h4" /></Base>
);
export const IconMedia = (p: IconProps) => (
  <Base {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.6" /><path d="M21 16l-5-5-6 6-3-3-4 4" /></Base>
);
export const IconStory = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="8.5" strokeDasharray="3 2.4" /><circle cx="12" cy="12" r="3.4" /></Base>
);
export const IconComment = (p: IconProps) => (
  <Base {...p}><path d="M20 15a3 3 0 0 1-3 3H8l-4 3V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3z" /></Base>
);
export const IconFlag = (p: IconProps) => (
  <Base {...p}><path d="M5 21V4M5 4h11l-1.6 3.4L16 11H5" /></Base>
);
export const IconShield = (p: IconProps) => (
  <Base {...p}><path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" /><path d="M9.2 12l2 2 3.6-3.8" /></Base>
);
export const IconBell = (p: IconProps) => (
  <Base {...p}><path d="M18 15V10a6 6 0 1 0-12 0v5l-1.6 2.4h15.2z" /><path d="M10 20a2 2 0 0 0 4 0" /></Base>
);
export const IconDatabase = (p: IconProps) => (
  <Base {...p}><ellipse cx="12" cy="6" rx="7.5" ry="3" /><path d="M4.5 6v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6" /><path d="M4.5 12v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" /></Base>
);
export const IconSliders = (p: IconProps) => (
  <Base {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Base>
);
export const IconScroll = (p: IconProps) => (
  <Base {...p}><path d="M6 3h11a2 2 0 0 1 2 2v13a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6" /><path d="M4 6a2 2 0 0 1 4 0v2H4z" /><path d="M9 9h7M9 13h7M9 17h4" /></Base>
);
export const IconUserCog = (p: IconProps) => (
  <Base {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 10.5-3.9" /><circle cx="17.5" cy="16.5" r="2.6" /><path d="M17.5 12.6v1.2M17.5 19.2v1.2M14.2 14.6l1 .6M19.8 18.2l1 .6M14.2 18.4l1-.6M19.8 14.8l1-.6" /></Base>
);
export const IconCode = (p: IconProps) => (
  <Base {...p}><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></Base>
);
export const IconChat = (p: IconProps) => (
  <Base {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z" /><path d="M9 11h6M9 14.5h3.5" /></Base>
);
export const IconChatAccounts = (p: IconProps) => (
  <Base {...p}><circle cx="8.5" cy="8" r="3" /><path d="M3 19a5.5 5.5 0 0 1 9.4-3.9" /><path d="M21 15.5a3.5 3.5 0 0 1-5 3.1L13.5 20l.7-2.4A3.5 3.5 0 1 1 21 15.5z" /></Base>
);
export const IconThreads = (p: IconProps) => (
  <Base {...p}><path d="M4 6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H8l-4 3z" /><path d="M17 9h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1l-3 2.5V18" /></Base>
);
export const IconGroup = (p: IconProps) => (
  <Base {...p}><circle cx="8" cy="9" r="2.4" /><circle cx="16" cy="9" r="2.4" /><path d="M3 18a5 5 0 0 1 10 0" /><path d="M13.5 14.2A5 5 0 0 1 21 18" /></Base>
);
export const IconMessageFlag = (p: IconProps) => (
  <Base {...p}><path d="M20 12a7.5 7.5 0 0 1-10.9 6.7L4.5 20l1.2-4.2A7.5 7.5 0 1 1 20 12z" /><path d="M12 8v4M12 15h.01" /></Base>
);
export const IconGavel = (p: IconProps) => (
  <Base {...p}><path d="M4 20h9" /><path d="M10.5 5.5l4 4" /><rect x="12" y="2.6" width="6.4" height="4" rx="1" transform="rotate(45 15.2 4.6)" /><path d="M9.4 8.6l-5 5a1.6 1.6 0 0 0 2.2 2.2l5-5" /></Base>
);
export const IconLock = (p: IconProps) => (
  <Base {...p}><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><path d="M12 14.5v2.5" /></Base>
);
export const IconActivity = (p: IconProps) => (
  <Base {...p}><path d="M3 12h4l2.5-7 4 14L16 12h5" /></Base>
);
export const IconSearch = (p: IconProps) => (
  <Base {...p}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></Base>
);
export const IconRefresh = (p: IconProps) => (
  <Base {...p}><path d="M20 11a8 8 0 1 0-.7 4.3" /><path d="M20 5v6h-6" /></Base>
);
export const IconChevron = (p: IconProps) => (
  <Base {...p}><path d="M9 6l6 6-6 6" /></Base>
);
export const IconClose = (p: IconProps) => (
  <Base {...p}><path d="M6 6l12 12M18 6L6 18" /></Base>
);
export const IconAlert = (p: IconProps) => (
  <Base {...p}><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></Base>
);
export const IconCheck = (p: IconProps) => (
  <Base {...p}><path d="M5 12.5l4.5 4.5L19 7" /></Base>
);
export const IconInfo = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></Base>
);
export const IconEye = (p: IconProps) => (
  <Base {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></Base>
);
export const IconTrash = (p: IconProps) => (
  <Base {...p}><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /><path d="M6 7l1 13h10l1-13" /><path d="M10 11v6M14 11v6" /></Base>
);
export const IconMenu = (p: IconProps) => (
  <Base {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Base>
);
export const IconLogout = (p: IconProps) => (
  <Base {...p}><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 8l-4 4 4 4M6 12h9" /></Base>
);
export const IconClock = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Base>
);
export const IconExternal = (p: IconProps) => (
  <Base {...p}><path d="M14 4h6v6" /><path d="M20 4l-8.5 8.5" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Base>
);
export const IconSpark = (p: IconProps) => (
  <Base {...p}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M18 17l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" /></Base>
);
export const IconSun = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" /></Base>
);
export const IconMoon = (p: IconProps) => (
  <Base {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5z" /></Base>
);
export const IconBan = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></Base>
);
export const IconUserCheck = (p: IconProps) => (
  <Base {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 11-3.2" /><path d="M15.5 17.5l2 2 4-4" /></Base>
);
export const IconShieldAlert = (p: IconProps) => (
  <Base {...p}><path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" /><path d="M12 8.5v4M12 15.5h.01" /></Base>
);
export const IconHistory = (p: IconProps) => (
  <Base {...p}><path d="M3.5 12a8.5 8.5 0 1 0 2.3-5.8L3.5 8.5" /><path d="M3.5 4v4.5H8" /><path d="M12 7.5V12l3 2" /></Base>
);

export const IconCopy = (p: IconProps) => (
  <Base {...p}><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></Base>
);
export const IconServer = (p: IconProps) => (
  <Base {...p}><rect x="2.5" y="3.5" width="19" height="6.5" rx="1.5" /><rect x="2.5" y="14" width="19" height="6.5" rx="1.5" /><path d="M6.5 6.75h.01M6.5 17.25h.01M10.5 6.75h.01M10.5 17.25h.01" /></Base>
);
