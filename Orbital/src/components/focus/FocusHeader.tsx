import { useState } from 'react';
import type { FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Mic, Send } from 'lucide-react';
import { fadeInUp, fadeInUpTransition, hoverScale, staggerContainer, tapScale } from '../../lib/motion';
import QuoteCard from '../overview/QuoteCard';

interface FocusHeaderProps {
  name: string;
  onAsk: (text: string) => void;
  onOpenVoiceMode: () => void;
}

export default function FocusHeader({ name, onAsk, onOpenVoiceMode }: FocusHeaderProps) {
  const [input, setInput] = useState('');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    onAsk(input);
    setInput('');
  }

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center gap-4 text-center"
    >
      <motion.p variants={fadeInUp} transition={fadeInUpTransition} className="text-lg font-semibold text-orbital-text">
        Welcome {name}, what shall we work on today?
      </motion.p>

      <motion.div variants={fadeInUp} transition={fadeInUpTransition} className="w-full">
        <QuoteCard containerClassName="bg-cosmic-surface-2 border border-cosmic-border" />
      </motion.div>

      <motion.form
        variants={fadeInUp}
        transition={fadeInUpTransition}
        onSubmit={handleSubmit}
        className="flex items-center gap-3 rounded-full pl-6 pr-2 py-2 w-full bg-cosmic-surface-2 border border-cosmic-border focus-within:border-orbital-accent-1/60 hover:border-orbital-accent-1/40 transition-colors"
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-orbital-text-faint flex-shrink-0">
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Just ask me anything"
          aria-label="Ask Orbital"
          className="flex-1 min-w-0 bg-transparent py-1.5 font-display font-semibold text-lg text-orbital-text placeholder:text-orbital-text focus:outline-none focus:placeholder:text-orbital-text-faint"
        />
        {input.trim() ? (
          <motion.button
            type="submit"
            whileHover={hoverScale}
            whileTap={tapScale}
            aria-label="Send"
            className="w-10 h-10 rounded-full bg-orbital-accent-1 flex items-center justify-center text-orbital-text flex-shrink-0"
          >
            <Send size={16} strokeWidth={2.5} />
          </motion.button>
        ) : (
          <motion.button
            type="button"
            whileHover={hoverScale}
            whileTap={tapScale}
            onClick={onOpenVoiceMode}
            aria-label="Talk to Orbital"
            className="w-10 h-10 rounded-full bg-gradient-to-br from-orbital-accent-2 to-orbital-accent-1 flex items-center justify-center text-cosmic-bg flex-shrink-0"
          >
            <Mic size={16} strokeWidth={2.5} />
          </motion.button>
        )}
      </motion.form>
    </motion.div>
  );
}
