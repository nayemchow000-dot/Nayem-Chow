import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle, Badge, Button, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose, Input } from '../components/ui';
import { Plus, Search, Edit2, Users, Check, Save, Image as ImageIcon, CheckSquare, Square, X, MapPin, Phone, MessageCircle, MoreVertical } from 'lucide-react';
import { Contact } from '../types';
import { apiFetch } from '../lib/api';
import CareRadarBell from '../components/CareRadarBell';
import PageChrome from '../components/PageChrome';

export default function Categories() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Left Panel State
  const [categorySearch, setCategorySearch] = useState('');
  const [activeCategoryName, setActiveCategoryName] = useState<string | null>(null);
  
  // Right Panel State
  const [memberSearch, setMemberSearch] = useState('');

  // Modals state
  const [editCategory, setEditCategory] = useState<any | null>(null);
  const [manageCategory, setManageCategory] = useState<string | null>(null);

  // Manage Members Modal State
  const [manageSearch, setManageSearch] = useState('');
  const [draftAddedIds, setDraftAddedIds] = useState<Set<string>>(new Set());
  const [draftRemovedIds, setDraftRemovedIds] = useState<Set<string>>(new Set());
  const [savingMembers, setSavingMembers] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [contRes, catRes] = await Promise.all([
        apiFetch('/api/contacts'),
        apiFetch('/api/custom-categories')
      ]);
      if (!contRes.ok || !catRes.ok) throw new Error('API request failed');
      const contData = await contRes.json();
      const catData = await catRes.json();
      setContacts(Array.isArray(contData) ? contData : []);
      const cats = Array.isArray(catData) ? catData : [];
      setCategories(cats);
      
      // Auto-select first category if none selected
      if (cats.length > 0 && !activeCategoryName) {
        setActiveCategoryName(cats[0].name);
      }
    } catch (err: any) {
      console.error("Error loading data:", err);
      setError("Unable to load data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setEditCategory({ name: '', banglaName: '', description: '', image: '', isActive: true, displayOrder: 0 });
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Sync initial selections when Manage Modal opens
  useEffect(() => {
    if (manageCategory) {
      setDraftAddedIds(new Set());
      setDraftRemovedIds(new Set());
      setManageSearch('');
    }
  }, [manageCategory]);

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCategory?.name) return;
    
    try {
      const isNew = !editCategory.id;
      const url = isNew ? '/api/custom-categories' : `/api/custom-categories/${editCategory.id}`;
      const method = isNew ? 'POST' : 'PUT';
      
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editCategory)
      });
      
      if (!res.ok) throw new Error('Failed to save category');
      
      const savedCat = await res.json();
      
      // Update UI instantly
      if (isNew) {
        setCategories([savedCat, ...categories]);
        setActiveCategoryName(savedCat.name);
      } else {
        setCategories(categories.map(c => c.id === savedCat.id ? savedCat : c));
        if (activeCategoryName === editCategory.originalName) {
           setActiveCategoryName(savedCat.name);
        }
      }
      
      setEditCategory(null);
      fetchData(); // Silently refresh background for member tag sync
    } catch (err) {
      console.error(err);
      alert('Failed to save category');
    }
  };

  const handleSaveMembers = async () => {
    if (!manageCategory) return;
    try {
      setSavingMembers(true);
      const res = await apiFetch('/api/contacts/bulk-assign-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryName: manageCategory,
          addedContactIds: Array.from(draftAddedIds),
          removedContactIds: Array.from(draftRemovedIds)
        })
      });
      if (!res.ok) throw new Error('Failed to save members');
      
      // Update local state to reflect instantly without full page refresh
      setContacts(prev => prev.map(c => {
        let tags = c.categoryTags || [];
        if (draftAddedIds.has(c.id)) {
          if (!tags.includes(manageCategory)) tags = [...tags, manageCategory];
        }
        if (draftRemovedIds.has(c.id)) {
          tags = tags.filter(t => t !== manageCategory);
        }
        return { ...c, categoryTags: tags };
      }));
      
      setManageCategory(null); // Close modal
    } catch(err) {
      console.error(err);
      alert('Failed to save members');
    } finally {
      setSavingMembers(false);
    }
  };

  const toggleMemberSelection = (contactId: string, currentlyHasTag: boolean) => {
    if (currentlyHasTag) {
      if (draftRemovedIds.has(contactId)) {
        const newRemoved = new Set(draftRemovedIds);
        newRemoved.delete(contactId);
        setDraftRemovedIds(newRemoved);
      } else {
        const newRemoved = new Set(draftRemovedIds);
        newRemoved.add(contactId);
        setDraftRemovedIds(newRemoved);
        if (draftAddedIds.has(contactId)) {
          const newAdded = new Set(draftAddedIds);
          newAdded.delete(contactId);
          setDraftAddedIds(newAdded);
        }
      }
    } else {
      if (draftAddedIds.has(contactId)) {
        const newAdded = new Set(draftAddedIds);
        newAdded.delete(contactId);
        setDraftAddedIds(newAdded);
      } else {
        const newAdded = new Set(draftAddedIds);
        newAdded.add(contactId);
        setDraftAddedIds(newAdded);
        if (draftRemovedIds.has(contactId)) {
          const newRemoved = new Set(draftRemovedIds);
          newRemoved.delete(contactId);
          setDraftRemovedIds(newRemoved);
        }
      }
    }
  };

  // Filtered data for UI
  const filteredCategories = categories.filter(c => 
    c.name.toLowerCase().includes(categorySearch.toLowerCase()) || 
    (c.banglaName && c.banglaName.toLowerCase().includes(categorySearch.toLowerCase()))
  );

  const activeCategoryObj = categories.find(c => c.name === activeCategoryName);
  
  const activeCategoryMembers = contacts.filter(c => 
    (c.categoryTags || []).includes(activeCategoryName || '')
  ).filter(c => 
    c.name.toLowerCase().includes(memberSearch.toLowerCase()) || 
    (c.phone && c.phone.includes(memberSearch))
  );

  const filteredMembersForManage = contacts.filter(c => 
    c.name.toLowerCase().includes(manageSearch.toLowerCase()) || 
    (c.phone && c.phone.includes(manageSearch))
  );
  
  const manageOriginalCount = contacts.filter(c => (c.categoryTags || []).includes(manageCategory || '')).length;
  const manageCurrentCount = manageOriginalCount + draftAddedIds.size - draftRemovedIds.size;

  return (
    <div className="flex flex-col lg:h-[calc(100vh-8rem)]">
      <PageChrome
        onPageAction={(actionId) => {
          if (actionId === 'new_category') {
            setEditCategory({ name: '', banglaName: '', description: '', image: '', isActive: true, displayOrder: 0 });
          }
        }}
      />
      <div className="mb-6">
        <div className="eyebrow text-accent mb-1">CAMPAIGN INDICATORS</div>
        <h1 className="text-3xl font-serif text-text">ক্যাটাগরি ও ক্যাম্পেইন</h1>
        <p className="text-muted mt-1 text-sm">ক্যাম্পেইন ও ট্যাগ তৈরি করে ভাইদের নির্দিষ্ট কার্যক্রমে যুক্ত করুন</p>
      </div>

      {error && <div className="p-4 bg-bad-soft text-bad rounded-2xl border border-bad-line mb-4">{error}</div>}

      <div className="flex flex-col lg:flex-row gap-6 flex-1 min-h-0">

        {/* LEFT PANEL: Category List */}
        <div data-tour="categories-workspace" className="w-full lg:w-80 flex flex-col gap-4 glass rounded-[22px] p-4 shrink-0">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
            <Input
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder="Search categories..."
              className="pl-10 h-10"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-80 lg:max-h-none">
            {loading ? (
              <div className="text-center py-10 text-muted text-sm">Loading...</div>
            ) : (
              filteredCategories.map(cat => {
                const isActive = activeCategoryName === cat.name;
                const memberCount = contacts.filter(c => (c.categoryTags || []).includes(cat.name)).length;

                return (
                  <div
                    key={cat.id}
                    onClick={() => setActiveCategoryName(cat.name)}
                    className={`relative group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all ${
                      isActive
                        ? 'bg-gradient-to-r from-accent/18 to-accent/4 border border-accent/35'
                        : 'bg-transparent border border-transparent hover:bg-surface-1'
                    } ${!cat.isActive ? 'opacity-50' : ''}`}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--accent)]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="flex items-center gap-3 truncate pl-1">
                      <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-accent/20 border-accent/35 text-accent-strong'
                          : 'bg-surface-1 border-line-1 text-muted'
                      }`}>
                        {cat.image ? (
                          <img src={cat.image} alt="" className="w-full h-full rounded-xl object-cover opacity-85" />
                        ) : (
                          <ImageIcon className="w-4 h-4" />
                        )}
                      </div>
                      <div className="truncate">
                        <h3 className={`text-sm font-medium truncate ${isActive ? 'text-accent-strong' : 'text-text'}`}>
                          {cat.banglaName || cat.name}
                        </h3>
                        <p className="text-xs text-muted truncate tabular-nums">{memberCount} Members</p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <Button
            variant="outline"
            onClick={() => setEditCategory({ name: '', banglaName: '', description: '', image: '', isActive: true, displayOrder: 0 })}
            className="w-full flex items-center gap-2 mt-auto"
          >
            <Plus className="w-4 h-4 text-accent" />
            Add Category
          </Button>
        </div>

        {/* RIGHT PANEL: Selected Category Details & Members */}
        <div className="flex-1 flex flex-col glass rounded-[22px] overflow-hidden min-w-0">
          {activeCategoryObj ? (
            <>
              {/* Category Header */}
              <div className="p-6 border-b border-line-1 relative overflow-hidden">
                {activeCategoryObj.image && (
                  <div
                    className="absolute inset-0 opacity-10 bg-cover bg-center"
                    style={{ backgroundImage: `url(${activeCategoryObj.image})` }}
                  />
                )}

                <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <h2 className="text-2xl font-serif text-text">{activeCategoryObj.banglaName || activeCategoryObj.name}</h2>
                      {!activeCategoryObj.isActive && (
                        <Badge variant="outline">Inactive</Badge>
                      )}
                    </div>
                    {activeCategoryObj.banglaName && (
                      <p className="text-sm text-accent mb-2">{activeCategoryObj.name}</p>
                    )}
                    {activeCategoryObj.description && (
                      <p className="text-sm text-muted max-w-2xl leading-relaxed">{activeCategoryObj.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      onClick={() => setManageCategory(activeCategoryObj.name)}
                      className="flex items-center gap-2"
                    >
                      <Users className="w-4 h-4" />
                      Manage Members
                    </Button>
                    <Button
                      onClick={() => setEditCategory({ ...activeCategoryObj, originalName: activeCategoryObj.name })}
                      variant="outline"
                      className="px-3"
                      title="Edit Category"
                    >
                      <Edit2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Members List Area */}
              <div className="p-6 flex-1 flex flex-col min-h-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <h3 className="text-lg font-medium text-text flex items-center gap-2">
                    Assigned Brothers
                    <Badge variant="success" className="tabular-nums">{activeCategoryMembers.length}</Badge>
                  </h3>
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                    <Input
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Search in category..."
                      className="pl-9 h-9 text-sm"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto pr-1">
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    {activeCategoryMembers.map(contact => (
                      <div key={contact.id} className="glass-2 rounded-2xl p-4 flex items-center justify-between group hover:border-accent/35 transition-all">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="w-10 h-10 rounded-full bg-accent/15 flex items-center justify-center shrink-0 border border-accent/30">
                            <span className="text-accent-strong font-medium text-sm">
                              {contact.name.charAt(0)}
                            </span>
                          </div>
                          <div className="truncate">
                            <h4 className="font-medium text-text truncate">{contact.name}</h4>
                            <div className="flex items-center gap-3 text-xs text-muted mt-1">
                              <span className="flex items-center gap-1 truncate"><MapPin className="w-3 h-3 text-accent" /> {contact.area || 'Unknown'}</span>
                              <span className="flex items-center gap-1 font-mono tabular-nums"><Phone className="w-3 h-3" /> {contact.phone}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 sm:opacity-80 group-hover:opacity-100 transition-opacity">
                          <CareRadarBell contactId={contact.id} compact />
                          <a href={`tel:${contact.phone}`} className="w-8 h-8 rounded-xl flex items-center justify-center bg-surface-2 border border-line-1 text-muted hover:text-accent-strong hover:border-accent/35 transition-colors">
                            <Phone className="w-4 h-4" />
                          </a>
                          <a href={`https://wa.me/+88${contact.phone}`} target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-xl flex items-center justify-center bg-surface-2 border border-line-1 text-muted hover:text-accent hover:border-accent/35 transition-colors">
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        </div>
                      </div>
                    ))}

                    {activeCategoryMembers.length === 0 && (
                      <div className="col-span-full py-12 text-center border border-dashed border-line-2 rounded-2xl">
                        <Users className="w-8 h-8 text-faint mx-auto mb-3" />
                        <p className="text-text/80 font-medium">No members found</p>
                        <p className="text-muted text-sm mt-1">Click "Manage Members" to assign brothers to this category.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-muted p-8">
              <ImageIcon className="w-12 h-12 mb-4 opacity-30" />
              <p>Select a category to view details</p>
            </div>
          )}
        </div>
      </div>

      {/* ---------------- MODALS ---------------- */}

      {/* Edit Category Modal */}
      <Dialog open={!!editCategory} onOpenChange={(open) => !open && setEditCategory(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editCategory?.id ? 'Edit Category' : 'Add New Category'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveCategory} className="space-y-4 mt-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted">English Name (System ID)</label>
              <Input
                value={editCategory?.name || ''}
                onChange={e => setEditCategory({...editCategory, name: e.target.value})}
                placeholder="e.g. Fajr Campaign"
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted">Bangla Name (Display Name)</label>
              <Input
                value={editCategory?.banglaName || ''}
                onChange={e => setEditCategory({...editCategory, banglaName: e.target.value})}
                placeholder="e.g. ফজর ক্যাম্পেইন"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted">Description</label>
              <Input
                value={editCategory?.description || ''}
                onChange={e => setEditCategory({...editCategory, description: e.target.value})}
                placeholder="Brief description..."
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted">Image URL</label>
              <Input
                value={editCategory?.image || ''}
                onChange={e => setEditCategory({...editCategory, image: e.target.value})}
                placeholder="https://..."
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="isActive"
                checked={editCategory?.isActive ?? true}
                onChange={e => setEditCategory({...editCategory, isActive: e.target.checked})}
                className="rounded accent-accent w-4 h-4 cursor-pointer"
              />
              <label htmlFor="isActive" className="text-sm cursor-pointer text-text">Active Status</label>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-line-1">
              <Button type="button" onClick={() => setEditCategory(null)} variant="outline">
                Cancel
              </Button>
              <Button type="submit">
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Members Modal (Bulk Assignment) */}
      <Dialog open={!!manageCategory} onOpenChange={(open) => {
        if (!open) {
          if (draftAddedIds.size > 0 || draftRemovedIds.size > 0) {
            if (!confirm('You have unsaved member selections. Are you sure you want to cancel?')) {
              return;
            }
          }
          setManageCategory(null);
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <div className="p-6 border-b border-line-1 shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="text-xl">Manage Members</DialogTitle>
                <DialogDescription className="mt-1">
                  Assign brothers to <strong className="text-accent-strong">{manageCategory}</strong>
                </DialogDescription>
              </div>
              <DialogClose className="text-muted hover:text-text transition-colors p-2 -mr-2 rounded-xl hover:bg-surface-2">
                <X className="w-5 h-5" />
              </DialogClose>
            </div>

            <div className="mt-4 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
              <Input
                value={manageSearch}
                onChange={e => setManageSearch(e.target.value)}
                placeholder="Search by name or phone..."
                className="pl-10"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-surface-2">
            {filteredMembersForManage.map(contact => {
              const originalHasTag = (contact.categoryTags || []).includes(manageCategory || '');
              const isAddedDraft = draftAddedIds.has(contact.id);
              const isRemovedDraft = draftRemovedIds.has(contact.id);

              const isSelected = (originalHasTag && !isRemovedDraft) || isAddedDraft;

              return (
                <div
                  key={contact.id}
                  onClick={() => toggleMemberSelection(contact.id, originalHasTag)}
                  className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-accent/12 border-accent/40'
                      : 'glass-2 hover:border-line-2'
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <div className={`shrink-0 transition-colors ${isSelected ? 'text-accent' : 'text-faint'}`}>
                      {isSelected ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
                    </div>
                    <div>
                      <h4 className={`font-medium ${isSelected ? 'text-accent-strong' : 'text-text'}`}>{contact.name}</h4>
                      <p className="text-xs text-muted">{contact.phone} • {contact.area || 'Unknown Area'}</p>
                    </div>
                  </div>
                  {isSelected && (
                    <Badge variant="success">
                      <Check className="w-3 h-3 mr-1" /> Added
                    </Badge>
                  )}
                </div>
              );
            })}

            {filteredMembersForManage.length === 0 && (
              <div className="text-center py-10 text-muted">
                No members found matching your search.
              </div>
            )}
          </div>

          <div className="p-4 border-t border-line-1 bg-surface-2 shrink-0 flex items-center justify-between">
            <div className="text-sm text-muted">
              Selected Members: <strong className="text-text text-base tabular-nums">{manageCurrentCount}</strong>
              {(draftAddedIds.size > 0 || draftRemovedIds.size > 0) && (
                <span className="ml-2 text-accent text-xs">
                  (Unsaved changes)
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <DialogClose asChild>
                <Button variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button
                onClick={handleSaveMembers}
                disabled={savingMembers || (draftAddedIds.size === 0 && draftRemovedIds.size === 0)}
                className="min-w-[120px]"
              >
                {savingMembers ? 'Saving...' : 'Save Members'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
