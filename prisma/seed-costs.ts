import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('Seeding default node type costs...')

  const nodeCosts = [
    {
      id: 'nt_ai_text_001',
      nodeType: 'ai-text',
      displayName: 'AI Text Generation',
      creditCost: 1.0,
      description: 'Cost per AI text generation request',
      isActive: true,
      apiCostPer1MTokens: 0.50,
      avgTokensPerRequest: 750
    },
    {
      id: 'nt_ai_image_001',
      nodeType: 'ai-image',
      displayName: 'AI Image Generation',
      creditCost: 1.0,
      description: 'Cost per AI image generated',
      isActive: true,
      apiCostPerUnit: 0.003
    },
    {
      id: 'nt_telegram_001',
      nodeType: 'telegram',
      displayName: 'Telegram Send',
      creditCost: 0.0,
      description: 'Cost per message/image sent to Telegram',
      isActive: true
    },
    {
      id: 'nt_face_swap_001',
      nodeType: 'face-swap',
      displayName: 'Face Swap',
      creditCost: 2.0,
      description: 'Cost per face swap operation',
      isActive: true,
      apiCostPerUnit: 0.01
    },
    {
      id: 'nt_text_input_001',
      nodeType: 'text-input',
      displayName: 'Text Input',
      creditCost: 0.0,
      description: 'Manual text input (free)',
      isActive: true
    },
    {
      id: 'nt_list_picker_001',
      nodeType: 'list-picker',
      displayName: 'List Picker',
      creditCost: 0.0,
      description: 'List selection (free)',
      isActive: true
    },
    {
      id: 'nt_image_set_001',
      nodeType: 'image-set',
      displayName: 'Image Set',
      creditCost: 0.0,
      description: 'Image collection (free)',
      isActive: true
    },
    // ==================== New Feature Costs ====================
    {
      id: 'nt_design_agent_msg_001',
      nodeType: 'design-agent-message',
      displayName: 'Design Agent Message',
      creditCost: 1.0,
      description: 'Cost per design agent chat message',
      isActive: true
    },
    {
      id: 'nt_character_create_001',
      nodeType: 'character-create',
      displayName: 'Character Creation',
      creditCost: 1.0,
      description: 'Cost per character creation',
      isActive: true
    },
    {
      id: 'nt_character_ref_001',
      nodeType: 'character-ref-upload',
      displayName: 'Character Reference Upload',
      creditCost: 1.0,
      description: 'Cost per character reference image upload',
      isActive: true
    },
    {
      id: 'nt_storyboard_script_001',
      nodeType: 'storyboard-script',
      displayName: 'Storyboard Script Generation',
      creditCost: 1.0,
      description: 'Cost per storyboard script generation',
      isActive: true
    },
    {
      id: 'nt_storyboard_tts_001',
      nodeType: 'storyboard-tts',
      displayName: 'Storyboard Text-to-Speech',
      creditCost: 3.0,
      description: 'Cost per minute of TTS audio generation',
      isActive: true,
      apiCostPerUnit: 0.10
    },
    {
      id: 'nt_storyboard_export_001',
      nodeType: 'storyboard-export',
      displayName: 'Storyboard Export',
      creditCost: 2.0,
      description: 'Cost per storyboard video export',
      isActive: true
    },
    {
      id: 'nt_workflow_schedule_001',
      nodeType: 'workflow-schedule',
      displayName: 'Workflow Schedule',
      creditCost: 1.0,
      description: 'Cost per workflow schedule execution',
      isActive: true
    },
    {
      id: 'nt_workflow_publish_001',
      nodeType: 'workflow-publish-template',
      displayName: 'Workflow Publish Template',
      creditCost: 5.0,
      description: 'Cost to publish a workflow as a template',
      isActive: true
    },
    {
      id: 'nt_upscale_2x_001',
      nodeType: 'upscale-2x',
      displayName: 'Image Upscale 2x',
      creditCost: 3.0,
      description: 'Cost per 2x image upscale',
      isActive: true,
      apiCostPerUnit: 0.02
    },
    {
      id: 'nt_upscale_4x_001',
      nodeType: 'upscale-4x',
      displayName: 'Image Upscale 4x',
      creditCost: 5.0,
      description: 'Cost per 4x image upscale',
      isActive: true,
      apiCostPerUnit: 0.04
    },
    {
      id: 'nt_bg_remove_001',
      nodeType: 'background-remove',
      displayName: 'Background Removal',
      creditCost: 2.0,
      description: 'Cost per background removal',
      isActive: true,
      apiCostPerUnit: 0.01
    },
    {
      id: 'nt_storage_overage_001',
      nodeType: 'storage-overage',
      displayName: 'Storage Overage',
      creditCost: 1.0,
      description: 'Cost per GB of storage over free tier limit',
      isActive: true
    }
  ]

  for (const cost of nodeCosts) {
    await prisma.nodeTypeCost.upsert({
      where: { nodeType: cost.nodeType },
      update: {
        apiCostPerUnit: cost.apiCostPerUnit,
        apiCostPer1MTokens: cost.apiCostPer1MTokens,
        avgTokensPerRequest: cost.avgTokensPerRequest
      },
      create: cost
    })
    console.log(`✓ Created/verified node cost: ${cost.nodeType}`)
  }

  // Set credit value configuration (default: $0.10 per credit)
  await prisma.config.upsert({
    where: { key: 'CREDIT_VALUE_USD' },
    update: { value: '0.10' },
    create: { key: 'CREDIT_VALUE_USD', value: '0.10' }
  })
  console.log('✓ Set credit value: $0.10 per credit')

  console.log('✅ Seed complete!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
