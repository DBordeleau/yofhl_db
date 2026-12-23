let holds = 0;
let restore = () => {};

/**
 * Stop the page scrolling while something is open over it, until the returned function is called. The page scrolls
 * again once every hold is released. The lock goes on html because globals.css gives html its own overflow value, so
 * browsers ignore the one on body.
 */
export function holdPage() {
    if (holds++ === 0) {
        const { style, clientWidth } = document.documentElement;
        const { overflow, paddingRight } = style;
        // the padding fills the space a desktop scrollbar leaves, so the page doesn't shift sideways
        const scrollbar = window.innerWidth - clientWidth;
        style.overflow = 'hidden';
        if (scrollbar > 0) style.paddingRight = `${scrollbar}px`;
        restore = () => Object.assign(style, { overflow, paddingRight });
    }
    return () => { if (--holds === 0) restore(); };
}
