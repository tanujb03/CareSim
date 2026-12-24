import 'react';

// Lets a component hand a number to its own styles, such as style={{ '--turns': 8 }}.
declare module 'react' {
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
