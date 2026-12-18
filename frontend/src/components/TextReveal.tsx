import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotion } from 'motion/react';

interface TextRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

export function TextReveal({ children, className, delay = 0 }: TextRevealProps) {
  const reduced = useReducedMotion();
  if (reduced) {
    return (
      <span className={className}>{children}</span>
    );
  }

  return (
    <motion.span
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.span>
  );
}
