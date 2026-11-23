import React, { useState, useEffect, useCallback } from 'react';
import apiClient from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';

const AdminStorePurchasesPage = () => {
  const [purchases, setPurchases] = useState([]);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const { user: adminUser } = useAuth();

  const fetchPurchases = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiClient.get('/admin/users/purchases', {
        params: { status: filter },
      });
      setPurchases(response || []);
    } catch (err) {
      setError(err.data?.message || err.message || 'An error occurred while fetching purchases.');
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    fetchPurchases();
  }, [fetchPurchases]);

  const handleView = (purchase) => {
    setSelectedPurchase(purchase);
  };

  const handleCloseModal = () => {
    setSelectedPurchase(null);
  };

  const handleRecordRefund = async (transaction) => {
    if (!window.confirm('Only continue if the refund has already been completed and verified in the WebXPay merchant portal. This action records the refund and closes the review item.')) return;
    const refundReference = prompt('Enter the WebXPay refund reference:');
    if (!refundReference || refundReference.trim().length < 3) return;
    const note = prompt('Optional refund note (for example, merchant portal confirmation details):') || '';
    try {
      await apiClient.post(`/admin/users/purchases/${transaction._id}/record-refund`, {
        transactionType: transaction.transactionType,
        refundReference: refundReference.trim(),
        note,
      });
      await fetchPurchases();
      handleCloseModal();
    } catch (err) {
      setError(err.data?.message || err.message || 'Unable to record the refund.');
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending':
        return 'bg-yellow-200 text-yellow-800';
      case 'completed':
      case 'active':
        return 'bg-green-200 text-green-800';
      case 'cancelled':
      case 'expired':
        return 'bg-gray-200 text-gray-800';
      case 'rejected':
        return 'bg-red-200 text-red-800';
      case 'refund_required':
        return 'bg-orange-200 text-orange-900';
      case 'refunded':
        return 'bg-purple-200 text-purple-900';
      default:
        return 'bg-gray-200 text-gray-800';
    }
  };

  const FilterButton = ({ status, children }) => (
    <button
      type="button"
      onClick={() => setFilter(status)}
      aria-pressed={filter === status}
      className={`px-4 py-2 text-sm font-medium rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
        filter === status
          ? 'bg-primary text-white'
          : 'bg-white text-gray-700 hover:bg-gray-50'
      }`}
    >
      {children}
    </button>
  );

  return (
    <>
      <div className="container mx-auto px-4 sm:px-8">
        <p className="mt-3 text-sm text-gray-600">Payment outcomes are confirmed by WebXPay and processed automatically. This page is for monitoring and reconciliation, not manual payment approval.</p>
        <div className="py-8">
          <div className="flex justify-between items-center">
            <h2 className="text-2xl font-semibold leading-tight">IPG Payment Monitoring</h2>
            <button type="button" onClick={fetchPurchases} disabled={isLoading} className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
                Refresh
            </button>
          </div>

          <div className="my-4 flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Filter payment records">
            <FilterButton status="all">All</FilterButton>
            <FilterButton status="pending">Pending</FilterButton>
            <FilterButton status="completed">Completed</FilterButton>
            <FilterButton status="active">Active subscriptions</FilterButton>
            <FilterButton status="cancelled">Cancelled</FilterButton>
            <FilterButton status="expired">Expired</FilterButton>
            <FilterButton status="rejected">Rejected</FilterButton>
            <FilterButton status="refund_required">Refund review</FilterButton>
            <FilterButton status="refunded">Refunded</FilterButton>
          </div>

          {error && <p className="text-red-500">{error}</p>}
          <div className="-mx-4 overflow-x-auto px-4 py-4 sm:mx-0 sm:px-0">
            <div className="inline-block min-w-full overflow-hidden rounded-lg shadow">
              <table className="min-w-full leading-normal" aria-label="Payment records">
                <thead>
                  <tr>
                    <th className="px-5 py-3 border-b-2 border-gray-200 bg-gray-100 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">User</th>
                    <th className="px-5 py-3 border-b-2 border-gray-200 bg-gray-100 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Type / Item</th>
                    <th className="px-5 py-3 border-b-2 border-gray-200 bg-gray-100 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Price</th>
                    <th className="px-5 py-3 border-b-2 border-gray-200 bg-gray-100 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                    <th className="px-5 py-3 border-b-2 border-gray-200 bg-gray-100 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Created At</th>
                    <th className="px-5 py-3 border-b-2 border-gray-200 bg-gray-100"></th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan="6" className="text-center py-4">Loading...</td></tr>
                  ) : purchases.length === 0 ? (
                    <tr><td colSpan="6" className="text-center py-4">No payment records found for this filter.</td></tr>
                  ) : (
                    purchases.map((purchase) => (
                      <tr key={purchase._id}>
                        <td className="px-5 py-5 border-b border-gray-200 bg-white text-sm">
                          <p className="text-gray-900 whitespace-no-wrap">{purchase.userId ? purchase.userId.name : 'Unknown User'}</p>
                        </td>
                        <td className="px-5 py-5 border-b border-gray-200 bg-white text-sm">
                          <p className="text-gray-900 whitespace-no-wrap">{purchase.transactionType === 'subscription' ? 'Subscription' : 'Store purchase'}</p><p className="text-gray-700 whitespace-no-wrap capitalize">{purchase.itemName || purchase.plan || purchase.itemId || 'Unknown item'}</p>
                        </td>
                        <td className="px-5 py-5 border-b border-gray-200 bg-white text-sm">
                          <p className="text-gray-900 whitespace-no-wrap">{purchase.itemPrice || purchase.amount || purchase.price || 'Not recorded'}</p>
                        </td>
                        <td className="px-5 py-5 border-b border-gray-200 bg-white text-sm">
                          <span className={`px-2 py-1 font-semibold leading-tight rounded-full text-xs ${getStatusColor(purchase.status)}`}>
                            {purchase.status}
                          </span>
                        </td>
                        <td className="px-5 py-5 border-b border-gray-200 bg-white text-sm">
                          <p className="text-gray-900 whitespace-no-wrap">{new Date(purchase.createdAt).toLocaleDateString()}</p>
                        </td>
                        <td className="px-5 py-5 border-b border-gray-200 bg-white text-sm text-right">
                          <button type="button" onClick={() => handleView(purchase)} className="rounded-md px-3 py-2 font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">View</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      {selectedPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 sm:p-6">
          <div role="dialog" aria-modal="true" aria-labelledby="payment-details-title" className="my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-8">
            <h2 id="payment-details-title" className="mb-4 text-2xl font-bold">Payment Details</h2>
            <p><strong>User:</strong> {selectedPurchase.userId ? selectedPurchase.userId.name : 'Unknown User'}</p>
            <p><strong>Type:</strong> {selectedPurchase.transactionType === 'subscription' ? 'Subscription' : 'Store purchase'}</p>
            <p><strong>Item:</strong> {selectedPurchase.itemName || selectedPurchase.plan || selectedPurchase.itemId || 'Unknown item'}</p>
            <p><strong>Price:</strong> {selectedPurchase.itemPrice || selectedPurchase.amount || selectedPurchase.price || 'Not recorded'}</p>
            <p><strong>Status:</strong> <span className={`px-2 py-1 font-semibold leading-tight rounded-full text-xs ${getStatusColor(selectedPurchase.status)}`}>{selectedPurchase.status}</span></p>
            <p><strong>Submitted:</strong> {new Date(selectedPurchase.createdAt).toLocaleString()}</p>
            {selectedPurchase.bankSlipUrl && (
              <div className="my-4">
                <img src={selectedPurchase.bankSlipUrl} alt="Bank slip" className="max-h-96 w-full object-contain" />
              </div>
            )}
            {(selectedPurchase.status === 'refund_required' || selectedPurchase.status === 'refunded') && (
              <div className={`my-4 p-3 rounded ${selectedPurchase.status === 'refunded' ? 'bg-purple-100 text-purple-900' : 'bg-orange-100 text-orange-900'}`}>
                <strong>{selectedPurchase.status === 'refunded' ? 'Refund completion recorded.' : 'Payment requires refund review.'}</strong>
                <p>{selectedPurchase.status === 'refunded' ? 'A superadmin recorded the completed refund. Verify the merchant reference in WebXPay if further reconciliation is needed.' : 'Do not approve or reject this transaction. Confirm the payment with WebXPay and process any refund through the merchant portal.'}</p>
                {selectedPurchase.refundReason && <p><strong>Reason:</strong> {selectedPurchase.refundReason}</p>}
                {selectedPurchase.paymentReference && <p><strong>Payment reference:</strong> {selectedPurchase.paymentReference}</p>}
                {selectedPurchase.paidLateAt && <p><strong>Payment received:</strong> {new Date(selectedPurchase.paidLateAt).toLocaleString()}</p>}
                {selectedPurchase.refundReference && <p><strong>Refund reference:</strong> {selectedPurchase.refundReference}</p>}
                {selectedPurchase.refundProcessedAt && <p><strong>Refund recorded:</strong> {new Date(selectedPurchase.refundProcessedAt).toLocaleString()}</p>}
                {selectedPurchase.refundNote && <p><strong>Refund note:</strong> {selectedPurchase.refundNote}</p>}
              </div>
            )}
            {selectedPurchase.status === 'rejected' && selectedPurchase.rejectionReason && (
              <div className="my-4 p-2 bg-red-100 text-red-700 rounded">
                  <strong>Rejection Reason:</strong> {selectedPurchase.rejectionReason}
              </div>
            )}
            {selectedPurchase.status === 'pending' && (
              <p className="my-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">Awaiting confirmation from WebXPay. Payment status and purchased benefits are updated by the verified gateway response. No manual action is required.</p>
            )}
            <div className="flex justify-end space-x-4">
              <button type="button" onClick={handleCloseModal} className="rounded-md bg-gray-100 px-4 py-2 text-gray-700 hover:bg-gray-200">Close</button>
              {adminUser?.role === 'superadmin' && selectedPurchase.status === 'refund_required' && (
                <button
                  onClick={() => handleRecordRefund(selectedPurchase)}
                  className="px-4 py-2 rounded-md text-white bg-purple-700 hover:bg-purple-800"
                >
                  Record completed refund
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AdminStorePurchasesPage;
