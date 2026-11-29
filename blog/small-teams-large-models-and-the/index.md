---
{
  "title": "Small Teams, Large Models, and the Review Imbalance",
  "subtitle": "Models now write more code than a small team can review line by line. Here's how I'm moving my team from reading diffs to verifying behaviour, without chasing every new methodology.",
  "date": "2026-11-29",
  "description": "Models now write more code than small teams can review line by line. How I'm moving my team from reading diffs to verifying behaviour with layer-by-layer visualizations, numerical tests and mutation testing, at a pace the team can follow.",
  "coverAlt": "A huge model console prints an endless scroll of unfamiliar code that piles up beside a VERIFY rig; a small team of three waits on the other side, one puzzled by the alien code, one holding the passing check.",
  "substackUrl": "https://blog.m-ashour.space/p/small-teams-large-models-and-the"
}
---
For most of my 10+ years in the industry, I've worked on small teams that own products end to end and wear multiple hats. Writing code and reviewing it used to be limited by the same thing: us. In the last two years that link broke. Large models write, and small teams verify, review, ship and own the result. That's an imbalance, and the way we used to review code doesn't survive it.

Both the amount and the style are totally different. The amount is much bigger, and the style is not the team's own. Even when they put in all the instructions and style guides they want, it still doesn't feel the same. Not only that, the models are writing code that the team didn't know they could write, and opening doors the team didn't know were there. So how do we review code that is this alien to the team with the same methodology we used for code they wrote themselves? We need a different way to verify it.

Simon Willison's [post on shipping code that is proven to work](https://simonwillison.net/2025/Dec/18/code-proven-to-work/) is worth reading. He argues for a verification-based approach to PR reviews: a PR should give the reviewer a way to verify that it complies with the requirements or fixes the issues it is supposed to fix, moving the review away from a diff-based review toward a verification-based one.

I like this technique and introduced a verification style to my team earlier this year, especially for the systems that run scientific models. The shift is not easy and doesn't feel natural at first. It feels like you are shipping blind, or at least that is what your senses signal.

My team builds pipelines that process satellite data through complex models, and those models are themselves composed of multiple models. Reading a large diff of that kind of code tells you very little about whether the output is right. So I started experimenting with using the LLMs to generate scripts that visualize the data output at each layer, not only at each step of the pipeline but at the layers inside the models themselves, and explored the ways this could help. Once it proved useful, I introduced it to the team, backed by numerical verifications written as tests. That was the team's first step toward making the review human-friendly, not only bot-friendly: the reviewer looks at what the code does to the data, not only at the code itself.

![Pixel-art diagram: a satellite thermal image passes through two chained models, A and B, each with three layers. A probe under every layer shows that layer's output as a small heatmap with a check mark; one layer in model A shows a striped artifact and is flagged, before the final hot-spot map passes.](image-1.png)

*Each layer inside each model gets its own thermal view and numerical checks, so a broken layer shows up before the final output does.*

The second thing I tried was mutation testing, to explore how good or bad our tests actually are. A green test suite can look reassuring and still prove very little. Mutation tests helped us find which tests are low value and which ones are actually helping.

Even with all that, I find myself doing quite a mix in my reviews. I still look at and read the code if it's of a readable length, and challenge the actual cases and assumptions. Then I use the AI reviews and try to find more ways to verify.

I think one of the challenges right now is that the new methodology hasn't reached its first stable form yet and is moving very fast, while the team members' ability to adapt to it varies a lot, and not everyone moves at the same speed.

Given that, I think the best way at the moment starts from within the team, not from the advertised latest and greatest methodologies. Tech leads should, in my opinion, sit with the team and try to understand how to design a suitable set of tools and paradigms that the team can actually adopt, then improve it step by step depending on how the team takes it and the value it returns. Throwing whatever advertised approach claims 10x productivity at the team can have a negative impact in the end. I have found that starting simple, introducing relatable custom tools, skills and guidelines to the team, following up on them, and updating them over time has worked best so far.

This approach will make your team move slower than the trend, which for me is OK as long as it keeps the team growing in a healthy way and shipping a stable product. The imbalance between what models write and what teams can review isn't going away. You don't fix it by making the team review faster; you fix it by changing what review means, at a pace the team can follow. In the end, the goal is to help the business grow and keep the clients happy, not to token-max.
