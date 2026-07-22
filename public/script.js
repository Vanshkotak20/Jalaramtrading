// Cart State
let cart = [];

// Shop Owner's WhatsApp Number (Replace with actual number, including country code, e.g., 919327983137)
const WHATSAPP_NUMBER = "919327983137"; 

// Function to add item to cart
function addToCart(name, price, qtyId) {
    let quantityToAdd = 1;
    if (qtyId) {
        let qtyInput = document.getElementById(qtyId);
        if (qtyInput) {
            quantityToAdd = parseInt(qtyInput.value) || 1;
            qtyInput.value = 1; // Reset after adding
        }
    }

    // Check if item already exists in cart
    let existingItem = cart.find(item => item.name === name);
    
    if (existingItem) {
        existingItem.quantity += quantityToAdd;
    } else {
        cart.push({ name: name, price: price, quantity: quantityToAdd });
    }
    
    updateCartUI();
    
    // Animate cart button to show it was added
    const cartBtn = document.getElementById('cart-toggle-btn');
    cartBtn.style.transform = 'scale(1.1)';
    cartBtn.style.backgroundColor = '#4caf50'; // Green briefly
    cartBtn.style.color = '#fff';
    setTimeout(() => {
        cartBtn.style.transform = '';
        cartBtn.style.backgroundColor = '';
        cartBtn.style.color = '';
    }, 300);
}

// Function to add a variant to cart (e.g., for Sand)
function addVariantToCart(baseName, selectId, qtyId) {
    let select = document.getElementById(selectId);
    let [variantName, price, rent] = select.value.split('|');
    price = parseInt(price);
    rent = parseInt(rent);
    
    let fullName = `${baseName} - ${variantName}`;
    
    let quantityToAdd = 1;
    if (qtyId) {
        let qtyInput = document.getElementById(qtyId);
        if (qtyInput) {
            quantityToAdd = parseInt(qtyInput.value) || 1;
            qtyInput.value = 1; // Reset after adding
        }
    }
    
    let existingItem = cart.find(item => item.name === fullName);
    
    if (existingItem) {
        existingItem.quantity += quantityToAdd;
    } else {
        cart.push({ name: fullName, price: price, rentPerItem: rent, quantity: quantityToAdd });
    }
    
    updateCartUI();
    
    // Animate cart button
    const cartBtn = document.getElementById('cart-toggle-btn');
    cartBtn.style.transform = 'scale(1.1)';
    cartBtn.style.backgroundColor = '#4caf50'; 
    cartBtn.style.color = '#fff';
    setTimeout(() => {
        cartBtn.style.transform = '';
        cartBtn.style.backgroundColor = '';
        cartBtn.style.color = '';
    }, 300);
}

// Function to handle custom quantity buttons
function decrementQty(id) {
    let input = document.getElementById(id);
    let val = parseInt(input.value) || 1;
    if (val > 1) {
        input.value = val - 1;
    }
}

function incrementQty(id) {
    let input = document.getElementById(id);
    let val = parseInt(input.value) || 1;
    input.value = val + 1;
}

// Function to modify quantity
function changeQuantity(name, change) {
    let itemIndex = cart.findIndex(item => item.name === name);
    
    if (itemIndex > -1) {
        cart[itemIndex].quantity += change;
        
        // Remove item if quantity goes to 0
        if (cart[itemIndex].quantity <= 0) {
            cart.splice(itemIndex, 1);
        }
    }
    
    updateCartUI();
}

// Function to handle direct input in the cart
function setCartItemQuantity(name, value) {
    let itemIndex = cart.findIndex(item => item.name === name);
    
    if (itemIndex > -1) {
        let newQty = parseInt(value);
        if (isNaN(newQty) || newQty <= 0) {
            cart.splice(itemIndex, 1);
        } else {
            cart[itemIndex].quantity = newQty;
        }
    }
    
    updateCartUI();
}

// Function to calculate rent (delivery fee)
function calculateRent(item) {
    if (item.name === 'Bricks') {
        let rent = 0;
        let qty = item.quantity;
        
        let blocksOf500 = Math.floor(qty / 500);
        rent += blocksOf500 * 300;
        
        let remainder = qty % 500;
        if (remainder > 0) {
            if (remainder < 250) {
                rent += 150;
            } else {
                rent += 200;
            }
        }
        return rent;
    }
    
    if (item.rentPerItem !== undefined) {
        return item.rentPerItem * item.quantity;
    }
    
    return 0;
}

// Function to update the Cart User Interface
function updateCartUI() {
    const cartCount = document.getElementById('cart-count');
    const cartItemsDiv = document.getElementById('cart-items');
    const cartTotalDiv = document.getElementById('cart-total');
    const checkoutForm = document.getElementById('checkout-form');
    
    // Update count
    let totalItems = 0;
    let totalPrice = 0;
    
    cartItemsDiv.innerHTML = ''; // Clear current list
    
    if (cart.length === 0) {
        cartItemsDiv.innerHTML = '<p>Your cart is empty.</p>';
        checkoutForm.classList.add('hidden');
    } else {
        checkoutForm.classList.remove('hidden');
        
        cart.forEach(item => {
            let rent = calculateRent(item);
            let itemTotal = (item.price * item.quantity) + rent;
            
            totalItems += item.quantity;
            totalPrice += itemTotal;
            
            // Create item row
            const div = document.createElement('div');
            div.className = 'cart-item';
            
            let rentHtml = rent > 0 ? `<br><small style="color:var(--primary-color);">+ ₹${rent} rent</small>` : '';
            
            div.innerHTML = `
                <div>
                    <strong>${item.name}</strong><br>
                    ₹${item.price} ${rentHtml}
                </div>
                <div class="cart-item-controls">
                    <button onclick="changeQuantity('${item.name}', -1)">-</button>
                    <input type="number" class="cart-qty-input" value="${item.quantity}" min="1" onchange="setCartItemQuantity('${item.name}', this.value)">
                    <button onclick="changeQuantity('${item.name}', 1)">+</button>
                </div>
                <div>₹${itemTotal}</div>
            `;
            cartItemsDiv.appendChild(div);
        });
    }
    
    cartCount.innerText = totalItems;
    cartTotalDiv.innerText = `Total: ₹${totalPrice}`;
}

// Function to toggle Cart Modal visibility
function toggleCart() {
    const modal = document.getElementById('cart-modal');
    const overlay = document.getElementById('cart-overlay');
    
    modal.classList.toggle('hidden');
    overlay.classList.toggle('hidden');
}

// Function to compile order and send to WhatsApp
function sendOrderToWhatsApp() {
    // 1. Validate Form
    const name = document.getElementById('buyer-name').value.trim();
    const phone = document.getElementById('buyer-phone').value.trim();
    const altPhone = document.getElementById('buyer-alt-phone').value.trim();
    const address = document.getElementById('buyer-address').value.trim();
    
    if (!name || !phone || !address) {
        alert("Please fill in your Name, Phone Number, and Address to place the order.");
        return;
    }
    
    if (cart.length === 0) {
        alert("Your cart is empty.");
        return;
    }
    
    // 2. Format the Cart Details for WhatsApp
    let orderText = `*NEW ORDER - JALARAM TRADING*%0A`;
    orderText += `--------------------------%0A`;
    
    let totalPrice = 0;
    cart.forEach(item => {
        let rent = calculateRent(item);
        let baseTotal = item.price * item.quantity;
        let itemTotal = baseTotal + rent;
        totalPrice += itemTotal;
        
        orderText += `▪️ *${item.name}*%0A`;
        orderText += `   Qty: ${item.quantity}%0A`;
        orderText += `   Price: ${item.quantity} x ₹${item.price} = ₹${baseTotal}%0A`;
        
        if (rent > 0) {
            orderText += `   Rent: ₹${rent}%0A`;
        }
        orderText += `   Subtotal: ₹${itemTotal}%0A%0A`;
    });
    
    orderText += `--------------------------%0A`;
    orderText += `*TOTAL BILL: ₹${totalPrice}*%0A%0A`;
    
    // 3. Add Customer Details
    orderText += `*CUSTOMER DETAILS:*%0A`;
    orderText += `👤 Name: ${name}%0A`;
    orderText += `📞 Phone: ${phone}%0A`;
    if (altPhone) {
        orderText += `📞 Alt Phone: ${altPhone}%0A`;
    }
    orderText += `🏠 Address: ${address}%0A`;
    
    // 4. Create WhatsApp Link & Redirect
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${orderText}`;
    
    // Clear cart & close modal after redirect
    cart = [];
    updateCartUI();
    toggleCart();
    document.getElementById('buyer-name').value = '';
    document.getElementById('buyer-phone').value = '';
    document.getElementById('buyer-alt-phone').value = '';
    document.getElementById('buyer-address').value = '';
    
    window.open(whatsappUrl, '_blank');
}

// Mobile Menu Functions
function toggleMenu() {
    const navMenu = document.getElementById('nav-menu');
    navMenu.classList.toggle('show-menu');
}

function closeMenu() {
    const navMenu = document.getElementById('nav-menu');
    navMenu.classList.remove('show-menu');
}
