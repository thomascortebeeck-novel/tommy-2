The signature TechWolf capsule. Two modes: `label + value` (the brand motif) or a plain tag via children.

```jsx
<Pill label="Role" value="Financial Analyst" />
<Pill label="Automate" value="Data Collection" tone="solid" />
<Pill tone="accent">AI ready</Pill>
<Pill>Python</Pill>
```

- `tone`: `default` (light fill) · `solid` (dark, for dark backgrounds) · `accent` (mint tint) · `outline`
- Always fully rounded. Use `solid` on dark/aurora backgrounds.
