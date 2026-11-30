// Shared framer-motion presets — Apple-ish spring/ease-out feel, fast (150-350ms).
// Every consumer that maps a list into motion.* items should pass
// `reduced` (from useReducedMotion()) through to these so the whole app
// respects prefers-reduced-motion consistently.

export const EASE_APPLE = [0.32, 0.72, 0, 1];

export function pageVariants(reduced) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
    };
  }
  return {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -6 },
  };
}

export const pageTransition = { duration: 0.28, ease: EASE_APPLE };

export function staggerContainer(reduced, stagger = 0.045) {
  return {
    hidden: {},
    show: {
      transition: reduced ? {} : { staggerChildren: stagger },
    },
  };
}

export function staggerItem(reduced) {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      show: { opacity: 1, transition: { duration: 0.15 } },
    };
  }
  return {
    hidden: { opacity: 0, y: 10 },
    show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_APPLE } },
  };
}

export function fadeIn(reduced, delay = 0) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.15, delay } },
    };
  }
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE_APPLE, delay } },
  };
}

export const hoverLift = {
  whileHover: { y: -2, scale: 1.01 },
  whileTap: { scale: 0.99 },
  transition: { duration: 0.18, ease: EASE_APPLE },
};

export const pressScale = {
  whileHover: { scale: 1.02 },
  whileTap: { scale: 0.97 },
  transition: { duration: 0.15, ease: EASE_APPLE },
};
