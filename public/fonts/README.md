# Fonts

Place licensed SF Pro Display `.woff2` files in this folder to let SeeSum embed SF Pro for Latin letters, numbers, and currency symbols.

Expected file names:

```text
public/fonts/sf-pro-display-thin.woff2
public/fonts/sf-pro-display-ultralight.woff2
public/fonts/sf-pro-display-light.woff2
public/fonts/sf-pro-display-regular.woff2
public/fonts/sf-pro-display-medium.woff2
public/fonts/sf-pro-display-semibold.woff2
public/fonts/sf-pro-display-bold.woff2
public/fonts/sf-pro-display-black.woff2
public/fonts/sf-pro-text-light.woff2
public/fonts/sf-pro-text-regular.woff2
public/fonts/sf-pro-text-medium.woff2
public/fonts/sf-pro-text-semibold.woff2
public/fonts/sf-pro-text-bold.woff2
public/fonts/sfmono-light.woff
public/fonts/sfmono-regular.woff
public/fonts/sfmono-medium.woff
public/fonts/sfmono-semibold.woff
```

SeeSum uses SF Pro Text for small Latin text, SF Pro Display for large numbers, and SF Mono for asset codes or monospaced metadata. If a file is not present, the browser falls back to the next font in the stack.
