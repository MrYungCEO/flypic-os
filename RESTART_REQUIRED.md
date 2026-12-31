# ⚠️ Dev Server Restart Required

The database schema has been updated and Prisma client has been regenerated, but the running Next.js dev server is still using the old Prisma client.

## ✅ What's Been Done:
- Database schema updated (NodeTypeCost table created, AiModel.creditCost added)
- Prisma client regenerated with new models
- Default node type costs seeded to database

## 🔄 Next Step: Restart the Dev Server

**Please stop and restart your development server:**

```bash
# Stop the current dev server (Ctrl+C)
# Then start it again:
npm run dev
# or
pnpm dev
# or
yarn dev
```

## 🎯 After Restart:

The admin credit control system will be fully functional:

1. Visit `/admin` in your browser
2. Click on the **"Credit Pricing"** tab (with Coins icon)
3. You'll see two sections:
   - **AI Model Costs** - Configure costs for each AI model (image/text)
   - **Node Type Costs** - Configure default costs for each node type

All credit costs are now dynamically controlled from the admin panel!

---

## 📊 Current Default Costs:

- **ai-text**: 1 credit per generation
- **ai-image**: 1 credit per image
- **face-swap**: 2 credits per operation
- **telegram**: 0 credits (free)
- **text-input, list-picker, image-set**: 0 credits (free)

These can all be changed from the admin panel after restart.
