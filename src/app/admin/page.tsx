import { getConfigs, getUsers, getAIModels } from './actions'
import { getNodeTypeCosts, getModelsWithCosts, getCreditValue } from './creditControlActions'
import { currentUser } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import AdminClient from './AdminClient'

export const dynamic = 'force-dynamic'

export default async function AdminDashboard() {
    const user = await currentUser()

    if (!user) {
        redirect('/sign-in')
    }

    const email = user.emailAddresses[0]?.emailAddress
    if (!email) {
        redirect('/sign-in')
    }

    // Get initial data - this will also create/update admin user if needed
    const [configs, users, models, nodeCosts, modelCosts, creditValue] = await Promise.all([
        getConfigs(),
        getUsers(),
        getAIModels(),
        getNodeTypeCosts(),
        getModelsWithCosts(),
        getCreditValue()
    ])

    return <AdminClient
        initialConfigs={configs}
        initialUsers={users}
        initialModels={models}
        initialNodeCosts={nodeCosts}
        initialModelCosts={modelCosts}
        initialCreditValue={creditValue}
        userEmail={email}
    />
}
