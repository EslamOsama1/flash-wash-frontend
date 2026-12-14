import AdminDashboardProvider from '@/components/admin/AdminDashboardProvider';
import AdminSidebar from '@/components/admin/AdminSidebar';

export default function AdminLayout({ children }) {
    return (
        <div className="min-h-screen bg-slate-50">

            <AdminDashboardProvider>
                <AdminSidebar />
                <main className="min-h-screen lg:pl-64">
                    {children}
                </main>
            </AdminDashboardProvider>

        </div>
    );
}