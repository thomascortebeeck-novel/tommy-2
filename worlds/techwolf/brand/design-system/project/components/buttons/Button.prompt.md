Primary action control for TechWolf — solid by default, with accent (mint), secondary (outline) and ghost variants.

```jsx
<Button variant="primary">Let's talk</Button>
<Button variant="accent" pill>Try it out</Button>
<Button variant="secondary" iconRight={<Icon name="arrow-right" />}>Read story</Button>
<Button variant="ghost" size="sm">Contact us</Button>
```

- `variant`: `primary` (ink solid, inverts on `.tw-dark`) · `accent` (mint, ink text) · `secondary` (outline) · `ghost` (text only)
- `size`: `sm` · `md` · `lg`; `pill` for fully-rounded
- `href` renders an `<a>`. Hover = gentle opacity; press = slight scale-down. Keep accent for emphasis, not every button.
