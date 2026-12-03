export function CorreiosLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="8" fill="#FFD400" />
      <path
        d="M9 13.5L20 13.5L15.5 20L20 26.5H9L13.5 20L9 13.5Z"
        fill="#003B6F"
      />
      <path
        d="M31 26.5L20 26.5L24.5 20L20 13.5H31L26.5 20L31 26.5Z"
        fill="#005CA9"
      />
    </svg>
  );
}
