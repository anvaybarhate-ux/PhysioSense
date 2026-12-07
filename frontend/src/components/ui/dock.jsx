import React, {
  Children,
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform
} from 'motion/react';

const DOCK_HEIGHT = 112;
const DEFAULT_MAGNIFICATION = 68;
const DEFAULT_DISTANCE = 140;
const DEFAULT_PANEL_HEIGHT = 58;

const DOCK_CSS = `
.phy-dock-outer{
  display:flex;
  align-items:flex-end;
  max-width:100%;
  overflow-x:auto;
  scrollbar-width:none;
}
.phy-dock-outer::-webkit-scrollbar{display:none}
.phy-dock-bar{
  margin:0 auto;
  display:flex;
  width:fit-content;
  align-items:flex-end;
  gap:10px;
  padding:8px 14px;
  border-radius:18px;
  background:rgba(255,255,255,.86);
  -webkit-backdrop-filter:blur(14px);
  backdrop-filter:blur(14px);
  border:1px solid rgba(24,48,36,.12);
  box-shadow:0 16px 36px -14px rgba(24,48,36,.28),inset 0 1px 0 rgba(255,255,255,.8);
}
.phy-dock-item{
  position:relative;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  aspect-ratio:1 / 1;
  border-radius:999px;
  background:#eff3ef;
  border:1px solid rgba(24,48,36,.1);
  color:#183024;
  cursor:pointer;
  text-decoration:none;
  transition:background .2s ease,color .2s ease,border-color .2s ease;
}
.phy-dock-item:hover,.phy-dock-item:focus-visible{
  background:#e1ede6;
  border-color:rgba(46,125,91,.35);
  color:#236146;
}
.phy-dock-item:focus-visible{
  outline:2px solid #2e7d5b;
  outline-offset:2px;
}
.phy-dock-item.primary{
  background:#2e7d5b;
  border-color:transparent;
  color:#ffffff;
}
.phy-dock-item.primary:hover,.phy-dock-item.primary:focus-visible{
  background:#236146;
  color:#ffffff;
}
.phy-dock-label{
  position:absolute;
  top:-30px;
  left:50%;
  width:max-content;
  white-space:pre;
  border-radius:7px;
  border:1px solid rgba(24,48,36,.12);
  background:#ffffff;
  padding:3px 8px;
  font-size:11.5px;
  font-weight:600;
  color:#183024;
  box-shadow:0 6px 14px -6px rgba(24,48,36,.25);
  pointer-events:none;
}
.phy-dock-icon{
  display:flex;
  align-items:center;
  justify-content:center;
}
`;

const DockContext = createContext(undefined);

function DockProvider({ children, value }) {
  return <DockContext.Provider value={value}>{children}</DockContext.Provider>;
}

function useDock() {
  const context = useContext(DockContext);
  if (!context) {
    throw new Error('useDock must be used within a DockProvider');
  }
  return context;
}

export function Dock({
  children,
  className = '',
  spring = { mass: 0.1, stiffness: 150, damping: 12 },
  magnification = DEFAULT_MAGNIFICATION,
  distance = DEFAULT_DISTANCE,
  panelHeight = DEFAULT_PANEL_HEIGHT
}) {
  const mouseX = useMotionValue(Infinity);
  const isHovered = useMotionValue(0);

  const maxHeight = useMemo(
    () => Math.max(DOCK_HEIGHT, magnification + magnification / 2 + 4),
    [magnification]
  );

  const heightRow = useTransform(isHovered, [0, 1], [panelHeight, maxHeight]);
  const height = useSpring(heightRow, spring);

  return (
    <>
      <style>{DOCK_CSS}</style>
      <motion.div
        style={{ height, scrollbarWidth: 'none' }}
        className="phy-dock-outer"
      >
        <motion.div
          onMouseMove={({ pageX }) => {
            isHovered.set(1);
            mouseX.set(pageX);
          }}
          onMouseLeave={() => {
            isHovered.set(0);
            mouseX.set(Infinity);
          }}
          className={`phy-dock-bar ${className}`.trim()}
          style={{ height: panelHeight }}
          role="toolbar"
          aria-label="Application dock"
        >
          <DockProvider value={{ mouseX, spring, distance, magnification }}>
            {children}
          </DockProvider>
        </motion.div>
      </motion.div>
    </>
  );
}

export function DockItem({
  children,
  className = '',
  onClick,
  href,
  ariaLabel
}) {
  const ref = useRef(null);
  const { distance, magnification, mouseX, spring } = useDock();
  const isHovered = useMotionValue(0);

  const mouseDistance = useTransform(mouseX, val => {
    const domRect = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - domRect.x - domRect.width / 2;
  });

  const widthTransform = useTransform(
    mouseDistance,
    [-distance, 0, distance],
    [40, magnification, 40]
  );

  const width = useSpring(widthTransform, spring);

  const handleKeyDown = e => {
    if (onClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onClick(e);
    }
  };

  const Component = href ? motion.a : motion.button;

  return (
    <Component
      ref={ref}
      href={href}
      type={href ? undefined : 'button'}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      aria-label={ariaLabel}
      style={{ width }}
      onHoverStart={() => isHovered.set(1)}
      onHoverEnd={() => isHovered.set(0)}
      onFocus={() => isHovered.set(1)}
      onBlur={() => isHovered.set(0)}
      className={`phy-dock-item ${className}`.trim()}
    >
      {Children.map(children, child =>
        cloneElement(child, { width, isHovered })
      )}
    </Component>
  );
}

export function DockLabel({ children, className = '', ...rest }) {
  const isHovered = rest.isHovered;
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!isHovered) return undefined;
    const unsubscribe = isHovered.on('change', latest => {
      setIsVisible(latest === 1);
    });
    return () => unsubscribe();
  }, [isHovered]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0, y: 0 }}
          animate={{ opacity: 1, y: -8 }}
          exit={{ opacity: 0, y: 0 }}
          transition={{ duration: 0.18 }}
          className={`phy-dock-label ${className}`.trim()}
          role="tooltip"
          style={{ x: '-50%' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DockIcon({ children, className = '', ...rest }) {
  const width = rest.width;
  const fallback = useMotionValue(40);
  const widthTransform = useTransform(width || fallback, val => val * 0.48);

  return (
    <motion.div
      style={{ width: widthTransform, height: widthTransform }}
      className={`phy-dock-icon ${className}`.trim()}
    >
      {children}
    </motion.div>
  );
}
