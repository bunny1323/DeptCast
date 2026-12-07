import React from 'react';
import { Route, Switch, useLocation, Link } from 'wouter';
import { Company } from './Company';
import { Team } from './Team';
import { Building2, Users, CreditCard } from 'lucide-react';
import { cn } from '../../lib/utils';

export const SettingsLayout = () => {
    const [location] = useLocation();

    const navItems = [
        { name: 'Company Profile', path: '/settings/company', icon: Building2 },
        { name: 'Team Members', path: '/settings/team', icon: Users },
        { name: 'Billing', path: '/settings/billing', icon: CreditCard },
    ];

    return (
        <div className="max-w-6xl mx-auto py-10 px-4 w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h1 className="text-3xl font-heading font-bold text-content-primary mb-8">Workspace Settings</h1>
            
            <div className="flex flex-col md:flex-row gap-8">
                {/* Sidebar */}
                <aside className="md:w-64 flex-shrink-0">
                    <nav className="flex flex-col gap-2">
                        {navItems.map((item) => {
                            const isActive = location === item.path;
                            return (
                                <Link key={item.path} href={item.path}>
                                    <span className={cn(
                                        "flex items-center gap-3 px-4 py-3 rounded-xl transition-all cursor-pointer font-medium text-sm",
                                        isActive 
                                            ? "bg-brand text-white border border-brand shadow-md shadow-brand/20"
                                            : "text-content-body hover:bg-slate-100 hover:text-content-primary"
                                    )}>
                                        <item.icon size={18} />
                                        {item.name}
                                    </span>
                                </Link>
                            )
                        })}
                    </nav>
                </aside>

                {/* Main Content Area */}
                <main className="flex-1 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                    <Switch>
                        <Route path="/settings/company" component={Company} />
                        <Route path="/settings/team" component={Team} />
                        <Route path="/settings/billing">
                            <div>
                                <h2 className="text-2xl font-bold text-content-heading mb-4">Billing & Subscription</h2>
                                <p className="text-content-secondary">Manage your Stripe subscription here. (Integration placeholder)</p>
                            </div>
                        </Route>
                        <Route path="/settings/users" component={Team} />
                        <Route>
                            <div className="p-10 text-center text-content-secondary">Select a settings category</div>
                        </Route>
                    </Switch>
                </main>
            </div>
        </div>
    );
};
