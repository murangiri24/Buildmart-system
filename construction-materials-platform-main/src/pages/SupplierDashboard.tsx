import { Navbar } from "@/components/Navbar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Plus, Edit, Trash2, Package, AlertCircle, Loader2,
  LayoutDashboard, ShoppingBag, Layers, ShoppingCart,
  Boxes, DollarSign, LogOut, Image as ImageIcon,
} from "lucide-react";

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  stock_quantity: number;
  unit: string;
  category_id: string;
  is_active: boolean;
  image_url: string | null;
  created_at: string;
}

interface Category {
  id: string;
  name: string;
}

interface Order {
  id: string;
  product_id: string;
  quantity: number;
  total_price: number;
  status: string;
  created_at: string;
  customer_name: string;
  customer_email: string;
  product_name: string;
  customer_phone?: string;
  shipping_address?: string;
}

type TabValue = "dashboard" | "myproducts" | "addproduct" | "categories" | "orders";

const SupplierDashboard = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabValue>("dashboard");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [isApproved, setIsApproved] = useState<boolean | null>(null);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    price: "",
    stock_quantity: "",
    unit: "piece",
    category_id: "",
  });

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [stats, setStats] = useState({
    totalProducts: 0,
    totalStock: 0,
    totalOrders: 0,
    totalRevenue: 0,
  });

  useEffect(() => {
    checkApprovalStatus();
    fetchCategories();
    fetchProducts();
  }, []);

  useEffect(() => {
    if (products.length > 0) fetchOrders();
  }, [products]);

  useEffect(() => {
    if (categories.length > 0 && !formData.category_id) {
      setFormData((prev) => ({ ...prev, category_id: categories[0].id }));
    }
  }, [categories]);

  const checkApprovalStatus = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_approved")
      .eq("id", session.user.id)
      .single();
    setIsApproved(profile?.is_approved ?? false);
  };

  const fetchCategories = async () => {
    const { data } = await supabase.from("categories").select("*").order("name");
    if (data) setCategories(data);
  };

  const fetchProducts = async () => {
    setLoadingProducts(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setLoadingProducts(false); return; }

    const { data } = await supabase
      .from("products")
      .select("*")
      .eq("supplier_id", session.user.id)
      .order("created_at", { ascending: false });

    if (data) {
      setProducts(data);
      setStats((prev) => ({
        ...prev,
        totalProducts: data.length,
        totalStock: data.reduce((sum, p) => sum + p.stock_quantity, 0),
      }));
    }
    setLoadingProducts(false);
  };

  const fetchOrders = async () => {
    setLoadingOrders(true);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setLoadingOrders(false); return; }

    const productIds = products.map((p) => p.id);
    if (productIds.length === 0) { setLoadingOrders(false); return; }

    const { data: orderItems } = await supabase
      .from("order_items")
      .select("*, product:products(*), order:orders(*)")
      .in("product_id", productIds);

    if (orderItems) {
      const formatted: Order[] = orderItems.map((item: any) => ({
        id: item.id,
        product_id: item.product_id,
        quantity: item.quantity,
        total_price: item.price * item.quantity,
        status: item.order?.status || "pending",
        created_at: item.order?.created_at,
        customer_name: item.order?.customer_name || "Customer",
        customer_email: item.order?.customer_email || "",
        product_name: item.product?.name || "Product",
        customer_phone: item.order?.customer_phone,
        shipping_address: item.order?.shipping_address,
      }));
      setOrders(formatted);
      setStats((prev) => ({
        ...prev,
        totalOrders: formatted.length,
        totalRevenue: formatted.reduce((sum, o) => sum + o.total_price, 0),
      }));
    }
    setLoadingOrders(false);
  };

  const uploadImage = async (file: File, userId: string): Promise<string> => {
    const ext = file.name.split(".").pop();
    const path = `${userId}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("product-images").upload(path, file);
    if (error) throw error;
    const { data: { publicUrl } } = supabase.storage.from("product-images").getPublicUrl(path);
    return publicUrl;
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Image size must be less than 5MB"); return; }
    setImageFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setImagePreview(reader.result as string);
    reader.onerror = () => toast.error("Failed to read image file");
    reader.readAsDataURL(file);
  };

  const validateForm = () => {
    if (!formData.name.trim()) { toast.error("Product name is required"); return false; }
    const price = parseFloat(formData.price);
    if (isNaN(price) || price <= 0) { toast.error("Valid price is required"); return false; }
    const qty = parseInt(formData.stock_quantity);
    if (isNaN(qty) || qty < 0) { toast.error("Valid stock quantity is required"); return false; }
    if (!formData.category_id) { toast.error("Please select a category"); return false; }
    return true;
  };

  const resetForm = () => {
    setEditingProduct(null);
    setFormData({ name: "", description: "", price: "", stock_quantity: "", unit: "piece", category_id: categories[0]?.id || "" });
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { toast.error("Please log in to add products."); return; }

    try {
      setUploading(true);
      let imageUrl = editingProduct?.image_url || null;
      if (imageFile) imageUrl = await uploadImage(imageFile, session.user.id);

      const productData = {
        name: formData.name,
        description: formData.description,
        price: parseFloat(formData.price),
        stock_quantity: parseInt(formData.stock_quantity),
        unit: formData.unit,
        category_id: formData.category_id,
        supplier_id: session.user.id,
        image_url: imageUrl,
        is_active: true,
      };

      if (editingProduct) {
        const { error } = await supabase.from("products").update(productData).eq("id", editingProduct.id);
        if (error) throw error;
        toast.success("Product updated successfully!");
      } else {
        const { error } = await supabase.from("products").insert(productData);
        if (error) throw error;
        toast.success("Product added successfully!");
      }

      resetForm();
      setActiveTab("myproducts");
      fetchProducts();
    } catch (error: any) {
      toast.error(error.message || "Failed to save product");
    } finally {
      setUploading(false);
    }
  };

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
    setFormData({
      name: product.name,
      description: product.description || "",
      price: product.price.toString(),
      stock_quantity: product.stock_quantity.toString(),
      unit: product.unit,
      category_id: product.category_id,
    });
    setImagePreview(product.image_url || null);
    setImageFile(null);
    setActiveTab("addproduct");
  };

  const handleDeleteClick = (id: string) => { setProductToDelete(id); setIsDeleteDialogOpen(true); };

  const confirmDelete = async () => {
    if (!productToDelete) return;
    const { error } = await supabase.from("products").delete().eq("id", productToDelete);
    if (error) toast.error("Failed to delete product");
    else { toast.success("Product deleted!"); fetchProducts(); }
    setIsDeleteDialogOpen(false);
    setProductToDelete(null);
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    const { error } = await supabase.from("orders").update({ status: newStatus }).eq("id", orderId);
    if (error) toast.error("Failed to update order status");
    else { toast.success(`Order ${newStatus}`); fetchOrders(); }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
    toast.success("Logged out successfully");
  };

  const statCards = [
    { label: "Total Products", value: stats.totalProducts, icon: Package, color: "text-blue-600" },
    { label: "Total Stock", value: stats.totalStock, icon: Boxes, color: "text-green-600" },
    { label: "Total Orders", value: stats.totalOrders, icon: ShoppingCart, color: "text-orange-600" },
    { label: "Total Revenue", value: `KSh ${stats.totalRevenue.toLocaleString()}`, icon: DollarSign, color: "text-purple-600" },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="container mx-auto px-4 py-6">
        {isApproved === false && (
          <Alert className="mb-6 border-yellow-500 bg-yellow-50">
            <AlertCircle className="h-4 w-4 text-yellow-600" />
            <AlertTitle className="text-yellow-800">Pending Approval</AlertTitle>
            <AlertDescription className="text-yellow-700">
              Your supplier account is awaiting admin approval. Products won't be visible to customers until approved.
            </AlertDescription>
          </Alert>
        )}

        {/* Top Tabs */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabValue)} className="mb-6">
          <TabsList className="w-full justify-start gap-1 overflow-x-auto flex-wrap h-auto">
            <TabsTrigger value="dashboard" className="gap-2"><LayoutDashboard className="h-4 w-4" />Dashboard</TabsTrigger>
            <TabsTrigger value="myproducts" className="gap-2"><ShoppingBag className="h-4 w-4" />My Products</TabsTrigger>
            <TabsTrigger value="addproduct" className="gap-2"><Plus className="h-4 w-4" />Add Product</TabsTrigger>
            <TabsTrigger value="categories" className="gap-2"><Layers className="h-4 w-4" />Categories</TabsTrigger>
            <TabsTrigger value="orders" className="gap-2"><ShoppingCart className="h-4 w-4" />Incoming Orders</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex gap-6 flex-col md:flex-row">
          {/* Sidebar - Only Dashboard and Logout */}
          <aside className="md:w-56 shrink-0">
            <div className="sticky top-8 space-y-2">
              <Button
                variant={activeTab === "dashboard" ? "default" : "ghost"}
                className={`w-full justify-start ${activeTab === "dashboard" ? "bg-primary text-primary-foreground" : ""}`}
                onClick={() => setActiveTab("dashboard")}
              >
                <LayoutDashboard className="mr-2 h-4 w-4" />Dashboard
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start text-red-500 hover:text-red-600 hover:bg-red-50"
                onClick={handleLogout}
              >
                <LogOut className="mr-2 h-4 w-4" />Logout
              </Button>
            </div>
          </aside>

          {/* Main Content */}
          <div className="flex-1 min-w-0">
            {/* DASHBOARD */}
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {statCards.map((s) => (
                    <Card key={s.label}>
                      <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium">{s.label}</CardTitle>
                        <s.icon className={`h-4 w-4 ${s.color}`} />
                      </CardHeader>
                      <CardContent>
                        <p className="text-2xl font-bold">{s.value}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle>Recent Orders</CardTitle>
                    <CardDescription>Latest customer orders for your products</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {orders.length === 0 ? (
                      <div className="text-center py-12">
                        <ShoppingCart className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
                        <p className="text-muted-foreground">No orders yet</p>
                        <p className="text-sm text-muted-foreground">When customers order your products, they'll appear here</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {orders.slice(0, 5).map((order) => (
                          <div key={order.id} className="flex items-center justify-between rounded-lg border p-3">
                            <div>
                              <p className="font-medium">{order.product_name}</p>
                              <p className="text-sm text-muted-foreground">
                                {order.quantity} items · KSh {order.total_price.toLocaleString()}
                              </p>
                              <p className="text-xs text-muted-foreground mt-1">Customer: {order.customer_name}</p>
                            </div>
                            <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                              order.status === "delivered" ? "bg-green-100 text-green-800" :
                              order.status === "shipped" ? "bg-blue-100 text-blue-800" :
                              "bg-yellow-100 text-yellow-800"
                            }`}>
                              {order.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* MY PRODUCTS */}
            {activeTab === "myproducts" && (
              <div>
                {loadingProducts ? (
                  <div className="flex justify-center p-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
                ) : products.length === 0 ? (
                  <Card className="p-12 text-center">
                    <Package className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                    <p className="text-xl text-muted-foreground mb-4">No products yet</p>
                    <Button onClick={() => setActiveTab("addproduct")}><Plus className="mr-2 h-4 w-4" />Add Your First Product</Button>
                  </Card>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {products.map((product) => (
                      <Card key={product.id}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start gap-3">
                            <div className="h-16 w-16 rounded-lg bg-muted flex items-center justify-center overflow-hidden shrink-0">
                              {product.image_url ? (
                                <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
                              ) : (
                                <Package className="h-8 w-8 text-muted-foreground" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between">
                                <CardTitle className="text-base truncate">{product.name}</CardTitle>
                                <div className="flex gap-1 shrink-0">
                                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEdit(product)}>
                                    <Edit className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDeleteClick(product.id)}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>
                              <CardDescription className="line-clamp-1">{product.description || "No description"}</CardDescription>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent>
                          <div className="flex justify-between text-sm">
                            <span className="font-medium">KSh {product.price.toLocaleString()}/{product.unit}</span>
                            <span className={product.stock_quantity > 10 ? "text-green-600" : "text-orange-600"}>
                              Stock: {product.stock_quantity}
                            </span>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ADD PRODUCT - WITH IMAGE UPLOAD */}
            {activeTab === "addproduct" && (
              <Card>
                <CardHeader>
                  <CardTitle>{editingProduct ? "Edit Product" : "Add New Product"}</CardTitle>
                  <CardDescription>Fill in the details to {editingProduct ? "update" : "add"} a product</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit} className="space-y-5">
                    {/* Image Upload Field */}
                    <div className="space-y-2">
                      <Label>Product Image</Label>
                      <div className="flex items-center gap-4">
                        {imagePreview ? (
                          <div className="h-24 w-24 rounded-lg overflow-hidden border bg-muted">
                            <img src={imagePreview} alt="Preview" className="h-full w-full object-cover" />
                          </div>
                        ) : (
                          <div className="h-24 w-24 rounded-lg border bg-muted flex items-center justify-center">
                            <ImageIcon className="h-8 w-8 text-muted-foreground" />
                          </div>
                        )}
                        <div className="flex-1">
                          <Input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageChange}
                            className="cursor-pointer"
                          />
                          <p className="text-xs text-muted-foreground mt-1">
                            Max size: 5MB. Supported formats: JPG, PNG, WEBP
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Product Name & Category */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="name">Product Name *</Label>
                        <Input
                          id="name"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          placeholder="e.g., Portland Cement"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Category *</Label>
                        <Select value={formData.category_id} onValueChange={(v) => setFormData({ ...formData, category_id: v })}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select category" />
                          </SelectTrigger>
                          <SelectContent>
                            {categories.map((cat) => (
                              <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Description */}
                    <div className="space-y-2">
                      <Label htmlFor="desc">Description</Label>
                      <Textarea
                        id="desc"
                        value={formData.description}
                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        rows={3}
                        placeholder="Describe your product..."
                      />
                    </div>

                    {/* Price, Stock, Unit */}
                    <div className="grid grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="price">Price (KSh) *</Label>
                        <Input
                          id="price"
                          type="number"
                          step="0.01"
                          value={formData.price}
                          onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                          placeholder="0.00"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="stock">Stock Quantity *</Label>
                        <Input
                          id="stock"
                          type="number"
                          value={formData.stock_quantity}
                          onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })}
                          placeholder="0"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Unit</Label>
                        <Select value={formData.unit} onValueChange={(v) => setFormData({ ...formData, unit: v })}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="piece">Piece</SelectItem>
                            <SelectItem value="bag">Bag</SelectItem>
                            <SelectItem value="ton">Ton</SelectItem>
                            <SelectItem value="kg">Kilogram</SelectItem>
                            <SelectItem value="meter">Meter</SelectItem>
                            <SelectItem value="liter">Liter</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-4">
                      <Button type="button" variant="outline" onClick={() => { resetForm(); setActiveTab("myproducts"); }}>
                        Cancel
                      </Button>
                      <Button type="submit" disabled={uploading}>
                        {uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {uploading ? "Saving..." : editingProduct ? "Update Product" : "Add Product"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* CATEGORIES */}
            {activeTab === "categories" && (
              <Card>
                <CardHeader>
                  <CardTitle>Product Categories</CardTitle>
                  <CardDescription>Browse products by category</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {categories.map((cat) => (
                      <div key={cat.id} className="text-center p-4 rounded-lg border bg-card hover:shadow-md transition-shadow cursor-pointer">
                        <Layers className="h-8 w-8 mx-auto mb-2 text-primary" />
                        <p className="font-medium">{cat.name}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* INCOMING ORDERS */}
            {activeTab === "orders" && (
              <Card>
                <CardHeader>
                  <CardTitle>Incoming Orders</CardTitle>
                  <CardDescription>Manage customer orders for your products</CardDescription>
                </CardHeader>
                <CardContent>
                  {loadingOrders ? (
                    <div className="flex justify-center p-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
                  ) : orders.length === 0 ? (
                    <div className="text-center py-12">
                      <ShoppingCart className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                      <p className="text-xl text-muted-foreground">No orders yet</p>
                      <p className="text-sm text-muted-foreground">When customers order your products, they'll appear here</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orders.map((order) => (
                        <Card key={order.id} className="overflow-hidden">
                          <CardContent className="p-4">
                            <div className="flex flex-col md:flex-row justify-between gap-4">
                              <div className="flex-1">
                                <div className="flex items-start justify-between">
                                  <div>
                                    <p className="font-semibold text-lg">{order.product_name}</p>
                                    <p className="text-sm text-muted-foreground mt-1">
                                      <span className="font-medium">Customer:</span> {order.customer_name}
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                      <span className="font-medium">Quantity:</span> {order.quantity} units
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                      <span className="font-medium">Total:</span> KSh {order.total_price.toLocaleString()}
                                    </p>
                                    {order.customer_phone && (
                                      <p className="text-sm text-muted-foreground">
                                        <span className="font-medium">Phone:</span> {order.customer_phone}
                                      </p>
                                    )}
                                    {order.shipping_address && (
                                      <p className="text-sm text-muted-foreground">
                                        <span className="font-medium">Address:</span> {order.shipping_address}
                                      </p>
                                    )}
                                    <p className="text-xs text-muted-foreground mt-2">
                                      Ordered: {new Date(order.created_at).toLocaleDateString()}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-col gap-2 min-w-[120px]">
                                <span className={`text-xs px-3 py-1 rounded-full text-center font-medium ${
                                  order.status === "delivered" ? "bg-green-100 text-green-800" :
                                  order.status === "shipped" ? "bg-blue-100 text-blue-800" :
                                  order.status === "processing" ? "bg-purple-100 text-purple-800" :
                                  "bg-yellow-100 text-yellow-800"
                                }`}>
                                  {order.status?.toUpperCase() || "PENDING"}
                                </span>
                                <Select value={order.status} onValueChange={(v) => updateOrderStatus(order.id, v)}>
                                  <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Update status" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="pending">Pending</SelectItem>
                                    <SelectItem value="processing">Processing</SelectItem>
                                    <SelectItem value="shipped">Shipped</SelectItem>
                                    <SelectItem value="delivered">Delivered</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        {/* Delete Confirmation Dialog */}
        <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Delete</DialogTitle>
              <DialogDescription>Are you sure you want to delete this product? This action cannot be undone.</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>Cancel</Button>
              <Button variant="destructive" onClick={confirmDelete}>Delete</Button>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

export default SupplierDashboard;